"""Hourly modelled weather for the Delhi forecast cell."""
import json
import math
from datetime import datetime, timezone
from urllib.request import Request, urlopen
from email.utils import parsedate_to_datetime
import logging
import time

from .forecast import HOUR

UNITS = {"temperature_2m": "°C", "relative_humidity_2m": "%",
         "wind_speed_10m": "m/s", "boundary_layer_height": "m"}
FEED = ("https://api.open-meteo.com/v1/forecast?latitude=28.61&longitude=77.21"
        "&hourly=" + ",".join(UNITS) + "&wind_speed_unit=ms&timeformat=unixtime&forecast_days=4")


def parse_weather(payload):
    hourly = payload["hourly"]
    units = payload["hourly_units"]
    if units.get("time") != "unixtime" or any(units.get(k) != v for k, v in UNITS.items()):
        raise ValueError("unexpected weather units")
    series = {}
    previous = None
    for stamp, *values in zip(hourly["time"], *(hourly[k] for k in UNITS), strict=True):
        if type(stamp) is not int or stamp % 3600 or (previous is not None and stamp <= previous):
            raise ValueError("expected ordered UTC hours")
        previous = stamp
        row = dict(zip(UNITS, values, strict=True))
        for key, value in row.items():
            if value is None:
                continue
            if type(value) not in (int, float) or not math.isfinite(value):
                raise ValueError("invalid weather value")
            if key != "temperature_2m" and (value < 0 or (key == "relative_humidity_2m" and value > 100)):
                raise ValueError("weather value out of range")
        if any(value is not None for value in values):
            series[datetime.fromtimestamp(stamp, timezone.utc)] = row
    return series


class WeatherSeries(dict):
    source = "MET Norway Locationforecast"
    source_url = "https://api.met.no/doc/License"


_met_cache = None
_met_next_fetch = 0.0


def parse_met_weather(payload):
    properties = payload["properties"]
    expected = {"air_temperature": "celsius", "relative_humidity": "%", "wind_speed": "m/s"}
    if any(properties["meta"]["units"].get(k) != v for k, v in expected.items()):
        raise ValueError("unexpected MET Norway units")
    hourly = {"time": [], **{key: [] for key in UNITS}}
    for point in properties["timeseries"]:
        stamp = datetime.fromisoformat(point["time"].replace("Z", "+00:00"))
        if stamp.utcoffset() is None or stamp.timestamp() % 3600:
            raise ValueError("expected UTC hours")
        values = point["data"]["instant"]["details"]
        hourly["time"].append(int(stamp.timestamp()))
        hourly["temperature_2m"].append(values.get("air_temperature"))
        hourly["relative_humidity_2m"].append(values.get("relative_humidity"))
        hourly["wind_speed_10m"].append(values.get("wind_speed"))
        hourly["boundary_layer_height"].append(None)
    return WeatherSeries(parse_weather({"hourly": hourly, "hourly_units": {"time": "unixtime", **UNITS}}))


def _met_cache_seconds(expires):
    minimum = 3 * 60 * 60
    if expires:
        try:
            expiry = parsedate_to_datetime(expires)
            if expiry.utcoffset() is not None:
                return max(minimum, expiry.timestamp() - time.time())
        except (ValueError, TypeError, OverflowError, OSError):
            pass
    return minimum


def fetch_met_weather():
    global _met_cache, _met_next_fetch
    if time.monotonic() < _met_next_fetch:
        if _met_cache is None:
            raise OSError("MET Norway retry cooling down")
        return _met_cache
    # Delhi is outside the Nordic region: identical requests at most every three hours.
    _met_next_fetch = time.monotonic() + _met_cache_seconds(None)
    request = Request(
        "https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=28.61&lon=77.21",
        headers={"User-Agent": "CleanAirSaathi/0.2 https://github.com/risbh19/cleanair-saathi"},
    )
    with urlopen(request, timeout=12) as response:
        expires = response.headers.get("Expires")
        series = parse_met_weather(json.load(response))
    current = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    if current not in series or not any(hour > current for hour in series):
        raise ValueError("missing current or future MET Norway hours")
    series.fetched_at = datetime.now(timezone.utc)
    _met_next_fetch = time.monotonic() + _met_cache_seconds(expires)
    _met_cache = series
    return series


def fetch_weather():
    try:
        with urlopen(FEED, timeout=12) as response:
            return parse_weather(json.load(response))
    except (OSError, ValueError, KeyError, TypeError, OverflowError) as exc:
        logging.getLogger(__name__).warning(
            "Open-Meteo weather unavailable (%s); trying MET Norway",
            type(exc).__name__,
        )
        return fetch_met_weather()


def weather_window(series, first, count):
    rows = []
    available = 0
    for offset in range(count):
        hour = first + offset * HOUR
        values = series.get(hour)
        available += values is not None
        rows.append({"timestamp": hour.isoformat(), **(values or dict.fromkeys(UNITS))})
    return {"hours": rows, "available_hours": available, "units": UNITS}
