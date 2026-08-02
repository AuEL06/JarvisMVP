from __future__ import annotations

import hashlib
import html
import threading
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Literal
from urllib.parse import urlparse
from xml.etree import ElementTree

import requests
from pydantic import BaseModel, Field

from .logs import emit_event


TIMEOUT_SECONDS = 8
WEATHER_CACHE_SECONDS = 15 * 60
NEWS_CACHE_SECONDS = 10 * 60
LAST_GOOD_SECONDS = 24 * 60 * 60

IPWHO_URL = "https://ipwho.is/"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"

FEEDS = {
    "domestic": (
        ("中新网", "https://www.chinanews.com.cn/rss/scroll-news.xml"),
        ("36氪", "https://36kr.com/feed"),
        ("新华网", "https://www.news.cn/politics/news_politics.xml"),
    ),
    "world": (
        ("新华网世界", "https://www.news.cn/world/news_world.xml"),
        ("China Daily World", "https://www.chinadaily.com.cn/rss/world_rss.xml"),
    ),
}


class Location(BaseModel):
    city: str
    region: str
    country: str
    latitude: float
    longitude: float


class CurrentWeather(BaseModel):
    temperature_c: float
    apparent_c: float
    humidity_pct: float
    weather_code: int
    wind_kph: float
    is_day: bool


class WeatherResponse(BaseModel):
    location: Location
    current: CurrentWeather
    source: str
    updated_at: str
    stale: bool = False
    error: str | None = None


class NewsItem(BaseModel):
    id: str
    title: str
    summary_zh: str | None = None
    source: str
    published_at: str | None = None
    url: str


class NewsResponse(BaseModel):
    items: list[NewsItem] = Field(default_factory=list)
    updated_at: str | None = None
    stale: bool = False
    error: str | None = None


class ProviderStatus(BaseModel):
    name: str
    healthy: bool
    latency_ms: float | None = None
    last_success_at: str | None = None
    error: str | None = None


class LiveDataUnavailable(RuntimeError):
    pass


_lock = threading.RLock()
_weather_cache: tuple[float, WeatherResponse] | None = None
_news_cache: dict[str, tuple[float, NewsResponse]] = {}
_provider_status: dict[str, ProviderStatus] = {}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _record_provider(name: str, started: float, error: Exception | None = None) -> None:
    latency = round((time.monotonic() - started) * 1000, 1)
    previous = _provider_status.get(name)
    _provider_status[name] = ProviderStatus(
        name=name,
        healthy=error is None,
        latency_ms=latency,
        last_success_at=_utc_now() if error is None else (previous.last_success_at if previous else None),
        error=None if error is None else str(error),
    )


def _request_json(name: str, url: str, **kwargs) -> dict:
    started = time.monotonic()
    try:
        response = requests.get(url, timeout=TIMEOUT_SECONDS, **kwargs)
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, dict):
            raise ValueError(f"{name} returned a non-object response")
        _record_provider(name, started)
        return payload
    except Exception as error:
        _record_provider(name, started, error)
        raise


def _fetch_weather() -> WeatherResponse:
    geo = _request_json("IPWho", IPWHO_URL)
    if geo.get("success") is False:
        raise ValueError(geo.get("message") or "IPWho could not locate this connection")
    latitude = float(geo["latitude"])
    longitude = float(geo["longitude"])
    weather = _request_json(
        "Open-Meteo",
        OPEN_METEO_URL,
        params={
            "latitude": latitude,
            "longitude": longitude,
            "current": (
                "temperature_2m,apparent_temperature,relative_humidity_2m,"
                "weather_code,wind_speed_10m,is_day"
            ),
            "timezone": "auto",
        },
    )
    current = weather.get("current")
    if not isinstance(current, dict):
        raise ValueError("Open-Meteo response has no current weather")
    return WeatherResponse(
        location=Location(
            city=str(geo.get("city") or "Unknown"),
            region=str(geo.get("region") or ""),
            country=str(geo.get("country") or "Unknown"),
            latitude=latitude,
            longitude=longitude,
        ),
        current=CurrentWeather(
            temperature_c=float(current["temperature_2m"]),
            apparent_c=float(current["apparent_temperature"]),
            humidity_pct=float(current["relative_humidity_2m"]),
            weather_code=int(current["weather_code"]),
            wind_kph=float(current["wind_speed_10m"]),
            is_day=bool(current["is_day"]),
        ),
        source="IPWho + Open-Meteo",
        updated_at=_utc_now(),
    )


def get_weather() -> WeatherResponse:
    global _weather_cache
    now = time.time()
    with _lock:
        if _weather_cache and now - _weather_cache[0] < WEATHER_CACHE_SECONDS:
            return _weather_cache[1].model_copy(deep=True)
    try:
        result = _fetch_weather()
    except Exception as error:
        emit_event(
            "system", "warning", "weather.failed", "Weather refresh failed",
            details={"error": str(error)}, entity_ref="weather",
        )
        with _lock:
            if _weather_cache and now - _weather_cache[0] <= LAST_GOOD_SECONDS:
                return _weather_cache[1].model_copy(update={"stale": True, "error": str(error)}, deep=True)
        raise LiveDataUnavailable(str(error)) from error
    with _lock:
        _weather_cache = (now, result)
    return result.model_copy(deep=True)


def _tag_name(element: ElementTree.Element) -> str:
    return element.tag.rsplit("}", 1)[-1].lower()


def _child_text(element: ElementTree.Element, names: set[str]) -> str | None:
    for child in element:
        if _tag_name(child) in names:
            value = "".join(child.itertext()).strip()
            if value:
                return html.unescape(value)
    return None


def _entry_url(element: ElementTree.Element) -> str | None:
    for child in element:
        if _tag_name(child) == "link":
            candidate = child.attrib.get("href") or (child.text or "").strip()
            if candidate and urlparse(candidate).scheme in {"http", "https"}:
                return candidate
    return None


def _published_iso(raw: str | None) -> str | None:
    if not raw:
        return None
    try:
        parsed = parsedate_to_datetime(raw)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except (TypeError, ValueError, OverflowError):
        try:
            return datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
        except (TypeError, ValueError):
            return None


def parse_feed(content: bytes, source: str) -> list[NewsItem]:
    root = ElementTree.fromstring(content)
    items: list[NewsItem] = []
    for entry in root.iter():
        if _tag_name(entry) not in {"item", "entry"}:
            continue
        title = _child_text(entry, {"title"})
        url = _entry_url(entry)
        if not title or not url:
            continue
        published = _published_iso(_child_text(entry, {"pubdate", "published", "updated", "date"}))
        digest = hashlib.sha256(f"{source}\0{url}".encode("utf-8")).hexdigest()[:20]
        items.append(
            NewsItem(
                id=digest,
                title=title,
                summary_zh=None,
                source=source,
                published_at=published,
                url=url,
            )
        )
    return items


def _fetch_feed(source: str, url: str) -> list[NewsItem]:
    started = time.monotonic()
    try:
        response = requests.get(
            url,
            timeout=TIMEOUT_SECONDS,
            headers={"User-Agent": "JarvisMVP/0.1 RSS Reader"},
        )
        response.raise_for_status()
        result = parse_feed(response.content, source)
        if not result:
            raise ValueError(f"{source} feed contains no usable items")
        _record_provider(source, started)
        return result
    except Exception as error:
        _record_provider(source, started, error)
        raise


def _fetch_news(scope: Literal["domestic", "world"]) -> NewsResponse:
    items_by_url: dict[str, NewsItem] = {}
    errors: list[str] = []
    for source, url in FEEDS[scope]:
        try:
            for item in _fetch_feed(source, url):
                items_by_url.setdefault(item.url, item)
        except Exception as error:
            errors.append(f"{source}: {error}")
    items = list(items_by_url.values())
    if not items:
        raise LiveDataUnavailable("; ".join(errors) or "No news provider returned data")
    items.sort(key=lambda item: item.published_at or "", reverse=True)
    return NewsResponse(items=items, updated_at=_utc_now(), error="; ".join(errors) or None)


def get_news(scope: Literal["domestic", "world"], limit: int = 12) -> NewsResponse:
    now = time.time()
    with _lock:
        cached = _news_cache.get(scope)
        if cached and now - cached[0] < NEWS_CACHE_SECONDS:
            return cached[1].model_copy(update={"items": cached[1].items[:limit]}, deep=True)
    try:
        result = _fetch_news(scope)
    except Exception as error:
        emit_event(
            "system", "warning", "news.failed", f"{scope.title()} news refresh failed",
            details={"scope": scope, "error": str(error)}, entity_ref=scope,
        )
        with _lock:
            cached = _news_cache.get(scope)
            if cached and now - cached[0] <= LAST_GOOD_SECONDS:
                return cached[1].model_copy(
                    update={"items": cached[1].items[:limit], "stale": True, "error": str(error)},
                    deep=True,
                )
        if isinstance(error, LiveDataUnavailable):
            raise
        raise LiveDataUnavailable(str(error)) from error
    with _lock:
        _news_cache[scope] = (now, result)
    return result.model_copy(update={"items": result.items[:limit]}, deep=True)


def get_provider_statuses() -> list[ProviderStatus]:
    with _lock:
        return [status.model_copy(deep=True) for status in sorted(_provider_status.values(), key=lambda item: item.name)]
