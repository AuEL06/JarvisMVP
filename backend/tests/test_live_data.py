from datetime import datetime

import pytest
import requests

from app.services import live_data


class FakeResponse:
    def __init__(self, *, payload=None, content=b"", status=200, json_error=None):
        self._payload = payload
        self.content = content
        self.status_code = status
        self._json_error = json_error

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"HTTP {self.status_code}")

    def json(self):
        if self._json_error:
            raise self._json_error
        return self._payload


@pytest.fixture(autouse=True)
def reset_live_data_state(monkeypatch):
    monkeypatch.setattr(live_data, "_weather_cache", None)
    monkeypatch.setattr(live_data, "_news_cache", {})
    monkeypatch.setattr(live_data, "_provider_status", {})


def geo_payload():
    return {
        "success": True,
        "city": "Shanghai",
        "region": "Shanghai",
        "country": "China",
        "latitude": 31.2304,
        "longitude": 121.4737,
    }


def weather_payload():
    return {
        "current": {
            "temperature_2m": 29.5,
            "apparent_temperature": 31.2,
            "relative_humidity_2m": 68,
            "weather_code": 2,
            "wind_speed_10m": 13.4,
            "is_day": 1,
        }
    }


def weather_response():
    return live_data.WeatherResponse(
        location=live_data.Location(
            city="Shanghai",
            region="Shanghai",
            country="China",
            latitude=31.2304,
            longitude=121.4737,
        ),
        current=live_data.CurrentWeather(
            temperature_c=29.5,
            apparent_c=31.2,
            humidity_pct=68,
            weather_code=2,
            wind_kph=13.4,
            is_day=True,
        ),
        source="IPWho + Open-Meteo",
        updated_at="2026-07-31T12:00:00Z",
    )


def news_response(scope="domestic"):
    return live_data.NewsResponse(
        items=[
            live_data.NewsItem(
                id=f"{scope}-1",
                title=f"{scope} headline",
                summary_zh=None,
                source="Source",
                published_at="2026-07-31T10:00:00Z",
                url=f"https://example.com/{scope}/1",
            )
        ],
        updated_at="2026-07-31T12:00:00Z",
    )


def test_weather_fetches_ipwho_then_open_meteo_and_preserves_fields(monkeypatch):
    calls = []

    def fake_get(url, **kwargs):
        calls.append((url, kwargs))
        if url == live_data.IPWHO_URL:
            return FakeResponse(payload=geo_payload())
        return FakeResponse(payload=weather_payload())

    monkeypatch.setattr(live_data.requests, "get", fake_get)
    result = live_data.get_weather()

    assert [call[0] for call in calls] == [live_data.IPWHO_URL, live_data.OPEN_METEO_URL]
    assert all(call[1]["timeout"] == live_data.TIMEOUT_SECONDS for call in calls)
    assert calls[1][1]["params"]["latitude"] == 31.2304
    assert calls[1][1]["params"]["longitude"] == 121.4737
    assert result.location.model_dump() == {
        "city": "Shanghai",
        "region": "Shanghai",
        "country": "China",
        "latitude": 31.2304,
        "longitude": 121.4737,
    }
    assert result.current.temperature_c == 29.5
    assert result.current.apparent_c == 31.2
    assert result.current.humidity_pct == 68
    assert result.current.weather_code == 2
    assert result.current.wind_kph == 13.4
    assert result.current.is_day is True
    assert result.source == "IPWho + Open-Meteo"
    assert result.stale is False
    assert result.error is None
    datetime.fromisoformat(result.updated_at.replace("Z", "+00:00"))


def test_weather_fresh_cache_avoids_network(monkeypatch):
    monkeypatch.setattr(live_data.time, "time", lambda: 1000.0)
    monkeypatch.setattr(live_data, "_fetch_weather", weather_response)
    first = live_data.get_weather()
    monkeypatch.setattr(
        live_data,
        "_fetch_weather",
        lambda: (_ for _ in ()).throw(AssertionError("fresh cache must avoid network")),
    )

    second = live_data.get_weather()

    assert second == first
    assert second is not first


def test_weather_uses_stale_last_good_for_timeout_within_24_hours(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(live_data.time, "time", lambda: now[0])
    monkeypatch.setattr(live_data, "_fetch_weather", weather_response)
    live_data.get_weather()
    now[0] += live_data.WEATHER_CACHE_SECONDS + 1
    monkeypatch.setattr(
        live_data,
        "_fetch_weather",
        lambda: (_ for _ in ()).throw(requests.Timeout("weather timeout")),
    )

    result = live_data.get_weather()

    assert result.stale is True
    assert result.error == "weather timeout"
    assert result.location.city == "Shanghai"


def test_weather_hard_fails_when_last_good_is_older_than_24_hours(monkeypatch):
    monkeypatch.setattr(live_data.time, "time", lambda: 1000.0 + live_data.LAST_GOOD_SECONDS + 1)
    monkeypatch.setattr(live_data, "_weather_cache", (1000.0, weather_response()))
    monkeypatch.setattr(
        live_data,
        "_fetch_weather",
        lambda: (_ for _ in ()).throw(requests.Timeout("expired weather")),
    )

    with pytest.raises(live_data.LiveDataUnavailable, match="expired weather"):
        live_data.get_weather()


@pytest.mark.parametrize(
    "responses",
    [
        [FakeResponse(payload=[]), None],
        [FakeResponse(json_error=ValueError("invalid json")), None],
        [FakeResponse(payload=geo_payload()), FakeResponse(payload={"current": "invalid"})],
    ],
)
def test_weather_rejects_malformed_json_shapes(monkeypatch, responses):
    queue = [response for response in responses if response is not None]
    monkeypatch.setattr(live_data.requests, "get", lambda *_args, **_kwargs: queue.pop(0))

    with pytest.raises(live_data.LiveDataUnavailable):
        live_data.get_weather()


def test_feed_parser_preserves_original_fields_and_rejects_unsafe_urls():
    xml = b"""<?xml version='1.0' encoding='utf-8'?>
    <rss><channel>
      <item><title>Original &amp; Exact</title><link>https://example.com/story</link>
        <pubDate>Thu, 31 Jul 2026 10:30:00 GMT</pubDate><description>Do not summarize me</description></item>
      <item><title>Unsafe JS</title><link>javascript:alert(1)</link></item>
      <item><title>Unsafe file</title><link>file:///C:/secret</link></item>
      <item><title>Missing URL</title></item>
    </channel></rss>"""

    items = live_data.parse_feed(xml, "Pinned Source")

    assert len(items) == 1
    item = items[0]
    assert item.title == "Original & Exact"
    assert item.url == "https://example.com/story"
    assert item.source == "Pinned Source"
    assert item.summary_zh is None
    assert item.published_at == "2026-07-31T10:30:00Z"
    assert len(item.id) == 20


def test_feed_parser_rejects_malformed_xml():
    with pytest.raises(Exception):
        live_data.parse_feed(b"<rss><item>", "Broken")


def test_rss_http_success_and_timeout_are_recorded(monkeypatch):
    xml = b"<rss><channel><item><title>Exact title</title><link>https://example.com/rss</link></item></channel></rss>"
    calls = []

    def successful_get(url, **kwargs):
        calls.append((url, kwargs))
        return FakeResponse(content=xml)

    monkeypatch.setattr(live_data.requests, "get", successful_get)
    items = live_data._fetch_feed("Pinned RSS", "https://example.com/feed.xml")
    assert items[0].title == "Exact title"
    assert items[0].summary_zh is None
    assert calls[0][1]["timeout"] == live_data.TIMEOUT_SECONDS
    assert calls[0][1]["headers"]["User-Agent"].startswith("JarvisMVP/")
    assert live_data.get_provider_statuses()[0].healthy is True

    monkeypatch.setattr(
        live_data.requests,
        "get",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(requests.Timeout("rss timeout")),
    )
    with pytest.raises(requests.Timeout, match="rss timeout"):
        live_data._fetch_feed("Pinned RSS", "https://example.com/feed.xml")
    assert live_data.get_provider_statuses()[0].healthy is False
    assert live_data.get_provider_statuses()[0].error == "rss timeout"


def test_news_deduplicates_urls_and_retains_partial_provider_error(monkeypatch):
    duplicate = live_data.NewsItem(
        id="one",
        title="Original title",
        source="First",
        published_at="2026-07-31T10:00:00Z",
        url="https://example.com/shared",
    )

    def fetch(source, _url):
        if source == live_data.FEEDS["domestic"][0][0]:
            return [duplicate]
        if source == live_data.FEEDS["domestic"][1][0]:
            return [duplicate.model_copy(update={"id": "two", "source": "Second"})]
        raise requests.Timeout("feed timeout")

    monkeypatch.setattr(live_data, "_fetch_feed", fetch)
    result = live_data._fetch_news("domestic")

    assert len(result.items) == 1
    assert result.items[0].source == "First"
    assert result.items[0].summary_zh is None
    assert "feed timeout" in result.error


def test_news_sources_are_pinned_for_domestic_and_world():
    assert live_data.FEEDS == {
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


def test_news_fresh_cache_limit_and_stale_last_good(monkeypatch):
    now = [1000.0]
    cached = news_response()
    cached.items.append(cached.items[0].model_copy(update={"id": "domestic-2", "url": "https://example.com/2"}))
    monkeypatch.setattr(live_data.time, "time", lambda: now[0])
    monkeypatch.setattr(live_data, "_fetch_news", lambda _scope: cached)
    live_data.get_news("domestic")
    monkeypatch.setattr(
        live_data,
        "_fetch_news",
        lambda _scope: (_ for _ in ()).throw(requests.Timeout("news timeout")),
    )

    fresh = live_data.get_news("domestic", limit=1)
    assert len(fresh.items) == 1
    assert fresh.stale is False

    now[0] += live_data.NEWS_CACHE_SECONDS + 1
    stale = live_data.get_news("domestic", limit=1)
    assert len(stale.items) == 1
    assert stale.stale is True
    assert stale.error == "news timeout"


def test_news_hard_fails_after_last_good_expiry_and_all_feed_timeouts(monkeypatch):
    real_fetch_news = live_data._fetch_news
    monkeypatch.setattr(live_data.time, "time", lambda: 1000.0 + live_data.LAST_GOOD_SECONDS + 1)
    monkeypatch.setattr(live_data, "_news_cache", {"world": (1000.0, news_response("world"))})
    monkeypatch.setattr(
        live_data,
        "_fetch_news",
        lambda _scope: (_ for _ in ()).throw(requests.Timeout("expired news")),
    )
    with pytest.raises(live_data.LiveDataUnavailable, match="expired news"):
        live_data.get_news("world")

    monkeypatch.setattr(live_data, "_news_cache", {})
    monkeypatch.setattr(live_data, "_fetch_news", real_fetch_news)
    monkeypatch.setattr(
        live_data,
        "_fetch_feed",
        lambda _source, _url: (_ for _ in ()).throw(requests.Timeout("offline")),
    )
    with pytest.raises(live_data.LiveDataUnavailable, match="offline"):
        live_data.get_news("world")
