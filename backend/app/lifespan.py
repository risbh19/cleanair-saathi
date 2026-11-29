"""Load fixture and replay data or refresh live forecast snapshots."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import json
import logging
from os import environ
from pathlib import Path
from urllib.error import HTTPError

from fastapi import FastAPI

from .brief import load_csv
from .services.forecast import fetch_model, parse_model
from .services.stations import refresh_stations
from .services.weather import fetch_weather, parse_weather

FIXTURE = Path(__file__).resolve().parents[1] / "data/fixtures/synthetic_day.csv"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


async def refresh(app: FastAPI, *, weather: bool = False) -> None:
    fetch = fetch_weather if weather else fetch_model
    while True:
        try:
            series = await asyncio.to_thread(fetch)
            fetched = utc_now()
            current = fetched.replace(minute=0, second=0, microsecond=0)
            if current not in series or not any(hour > current for hour in series):
                raise ValueError("missing current or future model hours")
            if weather:
                app.state.weather = (series, getattr(series, "fetched_at", fetched))
            else:
                app.state.snapshot = (series, fetched)
            delay = 3600
        except (OSError, ValueError, KeyError, TypeError, OverflowError) as exc:
            # Log only the numeric HTTP status, never provider URLs, bodies or headers.
            failure = f"HTTPError (status={exc.code})" if isinstance(exc, HTTPError) else type(exc).__name__
            logging.getLogger(__name__).warning("%s refresh failed: %s", "Delhi weather" if weather else "Delhi air", failure)
            delay = 300
        await asyncio.sleep(delay)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    mode = environ.get("DATA_MODE", "fixture")
    app.state.mode = mode
    app.state.snapshot = None
    app.state.weather = None
    app.state.stations = {}
    if mode == "fixture":
        observations = load_csv(FIXTURE)
        end = max(observations)
        observations.update(load_csv(FIXTURE.with_name("synthetic_forecast.csv")))
        app.state.snapshot = (observations, end)
        weather = parse_weather(json.loads(FIXTURE.with_name("synthetic_weather.json").read_text(encoding="utf-8")))
        app.state.weather = (weather, end)
        yield
    elif mode == "replay":
        folder = FIXTURE.parent / "delhi-winter-2025"
        def read(name):
            return json.loads((folder / name).read_text(encoding="utf-8"))
        app.state.archive = read("manifest.json")
        reference = datetime.fromisoformat(app.state.archive["as_of"])
        app.state.snapshot = (parse_model(read("air.json")), reference)
        app.state.weather = (parse_weather(read("weather.json")), reference)
        yield
    elif mode == "live":
        tasks = [asyncio.create_task(refresh(app)), asyncio.create_task(refresh(app, weather=True))]
        if key := environ.get("OPENAQ_API_KEY"):
            tasks.append(asyncio.create_task(refresh_stations(app, key)))
        try:
            yield
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
    else:
        raise RuntimeError("DATA_MODE must be fixture, replay or live")
