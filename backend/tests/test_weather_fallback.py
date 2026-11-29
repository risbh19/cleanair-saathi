import io
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from datetime import datetime, timezone, timedelta
from backend.app.services import weather as w
now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
payload = {"properties": {"meta": {"units": {"air_temperature": "celsius", "relative_humidity": "%", "wind_speed": "m/s"}}, "timeseries": [{"time": (now + timedelta(hours=i)).isoformat(), "data": {"instant": {"details": {"air_temperature": 20, "relative_humidity": 60, "wind_speed": 2}}}} for i in range(49)]}}
class Response(io.StringIO):
    headers = {}
class Tests(unittest.TestCase):
    def setUp(self):
        w._met_cache = None
        w._met_next_fetch = 0
    def test_mapping(self):
        series = w.parse_met_weather(payload)
        self.assertEqual(len(series), 49)
        self.assertEqual(series[now]["wind_speed_10m"], 2)
        self.assertIsNone(series[now]["boundary_layer_height"])
        self.assertEqual(series.source, "MET Norway Locationforecast")
    def test_rate_limit_fallback_and_cache(self):
        with patch.object(w, "urlopen", side_effect=[HTTPError("url",429,"limited",{},None), Response(json.dumps(payload))]) as fetch:
            series = w.fetch_weather()
            self.assertIs(w.fetch_met_weather(), series)
            self.assertEqual(fetch.call_count, 2)
            self.assertIn("CleanAirSaathi", fetch.call_args.args[0].get_header("User-agent"))
    def test_invalid_expiry_keeps_valid_forecast_and_minimum_cache(self):
        response = Response(json.dumps(payload))
        response.headers = {"Expires": "unknown"}
        with patch.object(w, "urlopen", return_value=response) as fetch, patch.object(w.time, "monotonic", return_value=100):
            series = w.fetch_met_weather()
            self.assertEqual(w._met_next_fetch, 10900)
            self.assertIs(w.fetch_met_weather(), series)
            fetch.assert_called_once()

    def test_longer_provider_expiry(self):
        with patch.object(w.time, "time", return_value=0):
            self.assertEqual(w._met_cache_seconds("Fri, 02 Jan 1970 00:00:00 GMT"), 86400)

    def test_bad_units(self):
        bad = json.loads(json.dumps(payload))
        bad["properties"]["meta"]["units"]["wind_speed"] = "km/h"
        with self.assertRaises(ValueError):
            w.parse_met_weather(bad)
    def test_outage_cooldown(self):
        with patch.object(w, "urlopen", side_effect=OSError("offline")) as fetch:
            for _ in range(2):
                with self.assertRaises(OSError):
                    w.fetch_met_weather()
            self.assertEqual(fetch.call_count, 1)
if __name__ == "__main__":
    unittest.main()
