import json
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from apscheduler.schedulers.background import BackgroundScheduler

from .database import init_db, get_connection
from .models import (
    ChatRequest,
    ChatResponse,
    HealthResponse,
    ModelDiscoveryRequest,
    ModelDiscoveryResponse,
    PersonaDimension,
    ScreenshotRecord,
    SettingsPayload,
    SettingsResponse,
    ReportRecord,
    KnowledgeRecord,
    SoulDiff,
    SoulDocument,
    SoulRevisionList,
    SoulUpdateRequest,
)
from .services.screenshot import capture_screenshot, get_recent_screenshots
from .services.ollama_client import OllamaClient
from .services.memory import (
    save_chat_message,
    get_recent_chat_messages,
    save_memory_fact,
    get_memory_facts,
)
from .services.persona import (
    init_persona,
    get_persona_dimensions,
    update_persona_dimension,
    build_persona_summary_text,
)
from .services.llm_client import ExternalApiClient, ExternalApiError
from .services.settings import (
    init_settings,
    get_all_settings,
    update_settings,
    get_setting,
)
from .services import reports as reports_service
from .services import knowledge as knowledge_service
from .services.soul import (
    SoulRevisionNotFound,
    SoulValidationError,
    build_chat_messages,
    get_revision_diff,
    get_soul_document,
    init_soul,
    list_revisions,
    restore_revision,
    save_soul,
)
from .services.evolution import (
    EvolutionState,
    get_evolution_status,
    init_evolution,
    start_evolution_background,
)
from .services.live_data import (
    LiveDataUnavailable,
    NewsResponse,
    ProviderStatus,
    WeatherResponse,
    get_news,
    get_provider_statuses,
    get_weather,
)
from .services.logs import (
    InvalidLogCursor,
    LogPage,
    OperationalEvent,
    cleanup_operational_events,
    emit_event,
    export_logs,
    query_logs,
)
from .security import ALLOWED_ORIGINS, API_TOKEN_HEADER, ApiTokenMiddleware


MIN_INTERVAL = 15
MAX_INTERVAL = 120

scheduler = BackgroundScheduler()


def _current_ollama_url() -> str:
    return get_setting("ollama_url")


def _current_vision_model() -> str:
    return get_setting("vision_model")


def _current_text_model() -> str:
    return get_setting("text_model")


def _current_interval() -> int:
    return int(get_setting("screenshot_interval"))


def _scheduled_screenshots_enabled() -> bool:
    return get_setting("screenshot_enabled").lower() in ("true", "1", "yes", "on")


def vision_client() -> OllamaClient:
    return OllamaClient(base_url=_current_ollama_url(), model=_current_vision_model())


def text_client() -> OllamaClient:
    return OllamaClient(base_url=_current_ollama_url(), model=_current_text_model())


def external_client() -> ExternalApiClient:
    protocol = get_setting("external_api_protocol")
    stored_key = get_setting("external_api_key", "").strip()
    environment_key = os.environ.get("JARVIS_EXTERNAL_API_KEY", "").strip()
    if not environment_key:
        environment_key = (
            os.environ.get("ANTHROPIC_API_KEY", "").strip()
            if protocol == "anthropic"
            else os.environ.get("OPENAI_API_KEY", "").strip()
        )
    return ExternalApiClient(
        protocol=protocol,
        base_url=get_setting("external_api_url"),
        model=get_setting("external_api_model"),
        api_key=stored_key or environment_key,
    )


def selected_text_client():
    provider = get_setting("chat_provider")
    if provider == "local":
        return provider, "ollama", _current_text_model(), text_client()
    if provider == "external":
        client = external_client()
        return provider, client.protocol, client.model, client
    raise RuntimeError(f"Unsupported chat provider: {provider}")


def _update_screenshot_interval(elapsed: float):
    job = scheduler.get_job("screenshot")
    if job is None:
        return
    current = job.trigger.interval.total_seconds()
    if elapsed > 10:
        new_interval = min(MAX_INTERVAL, max(int(elapsed * 2), int(current) + 5))
    else:
        new_interval = max(MIN_INTERVAL, int(current) - 5)
    if new_interval != int(current):
        scheduler.reschedule_job("screenshot", trigger="interval", seconds=new_interval)


def _ensure_min_interval(seconds: float):
    job = scheduler.get_job("screenshot")
    if job is None:
        return
    current = job.trigger.interval.total_seconds()
    if current < seconds:
        scheduler.reschedule_job("screenshot", trigger="interval", seconds=int(seconds))


def _sync_screenshot_job(
    enabled: bool | None = None,
    interval: int | None = None,
):
    should_run = _scheduled_screenshots_enabled() if enabled is None else enabled
    job = scheduler.get_job("screenshot")
    if not should_run:
        if job is not None:
            scheduler.remove_job("screenshot")
        return

    seconds = _current_interval() if interval is None else interval
    if job is None:
        scheduler.add_job(
            scheduled_screenshot_job,
            "interval",
            seconds=seconds,
            id="screenshot",
            replace_existing=True,
        )
    else:
        scheduler.reschedule_job("screenshot", trigger="interval", seconds=seconds)


def scheduled_screenshot_job():
    if not _scheduled_screenshots_enabled():
        return
    _ensure_min_interval(60)
    start = time.time()
    try:
        record, img = capture_screenshot(save=True)
        if record.get("image_path"):
            client = vision_client()
            summary = client.vision_summary(img)
            with get_connection() as conn:
                conn.execute(
                    "UPDATE screenshots SET vision_summary = ? WHERE id = ?",
                    (summary, record["id"]),
                )
            if summary:
                save_memory_fact(
                    "screen_observation",
                    summary,
                    confidence=75,
                    source="scheduled_screenshot",
                )
    except Exception as e:
        print(f"Scheduled screenshot failed: {e}")
    finally:
        elapsed = time.time() - start
        try:
            _update_screenshot_interval(elapsed)
        except Exception:
            pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    cleanup_operational_events()
    init_settings()
    init_persona()
    init_soul()
    init_evolution()
    _sync_screenshot_job()
    scheduler.start()
    start_evolution_background()
    yield
    scheduler.shutdown()


app = FastAPI(title="Jarvis Backend", version="0.1.0", lifespan=lifespan)

app.add_middleware(ApiTokenMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "OPTIONS"],
    allow_headers=["Content-Type", API_TOKEN_HEADER],
)


@app.get("/health", response_model=HealthResponse)
def health():
    db_ok = False
    try:
        with get_connection() as conn:
            conn.execute("SELECT 1")
        db_ok = True
    except Exception:
        pass
    client = vision_client()
    ollama_ok = client.health()
    available_models = client.list_models()
    return HealthResponse(
        status="ok",
        db_ok=db_ok,
        ollama_ok=ollama_ok,
        version="0.1.0",
        current_model=_current_vision_model(),
        available_models=available_models,
    )


@app.post("/screenshot", response_model=ScreenshotRecord)
def screenshot():
    record, img = capture_screenshot(save=True)
    if record.get("image_path"):
        client = vision_client()
        summary = client.vision_summary(img)
        with get_connection() as conn:
            conn.execute(
                "UPDATE screenshots SET vision_summary = ? WHERE id = ?",
                (summary, record["id"]),
            )
        record["vision_summary"] = summary
        if summary:
            save_memory_fact(
                "screen_observation",
                summary,
                confidence=75,
                source="manual_screenshot",
            )
    return ScreenshotRecord(**record)


def _messages_for_chat(req: ChatRequest) -> list[dict]:
    persona_summary = build_persona_summary_text()
    recent_screens = []
    if req.use_recent_screenshots > 0:
        recent_screens = get_recent_screenshots(req.use_recent_screenshots)
    recent_msgs = get_recent_chat_messages(10)
    return build_chat_messages(
        user_message=req.message,
        user_profile=persona_summary,
        recent_history=recent_msgs,
        screen_context=recent_screens,
    )


def _provider_details(provider: str, protocol: str, model: str, started: float, **extra) -> dict:
    return {
        "provider": provider,
        "protocol": protocol,
        "model": model,
        "operation": "chat",
        "latency_ms": round((time.perf_counter() - started) * 1000, 2),
        **extra,
    }


def _record_chat_success(
    req: ChatRequest,
    content: str,
    provider: str,
    protocol: str,
    model: str,
    started: float,
    **extra,
) -> None:
    save_chat_message("user", req.message)
    save_chat_message("assistant", content)
    emit_event(
        "provider", "info", "provider.selected", f"Selected {provider} for chat",
        details=_provider_details(provider, protocol, model, started, **extra),
    )


def _record_chat_failure(
    provider: str,
    protocol: str,
    model: str,
    started: float,
    error: Exception | str,
) -> str:
    message = str(error)
    emit_event(
        "provider", "error", "provider.failed", f"{provider.title()} chat request failed",
        details=_provider_details(provider, protocol, model, started, error=message),
    )
    return message


@app.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest):
    messages = _messages_for_chat(req)
    provider, protocol, model, client = selected_text_client()
    started = time.perf_counter()
    result = client.chat(messages)
    if "error" in result:
        message = _record_chat_failure(provider, protocol, model, started, result["error"])
        raise HTTPException(status_code=502, detail=message)
    content = result.get("content") or result.get("message", {}).get("content", "")
    if not content:
        message = _record_chat_failure(provider, protocol, model, started, "Provider returned an empty response")
        raise HTTPException(status_code=502, detail=message)
    _record_chat_success(req, content, provider, protocol, model, started)
    return ChatResponse(content=content)


def _ndjson(event: dict) -> bytes:
    return (json.dumps(event, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def _chat_stream(req: ChatRequest):
    provider, protocol, model, client = selected_text_client()
    started = time.perf_counter()
    first_token_at = None
    chunks = []
    yield _ndjson({"type": "start", "provider": provider, "protocol": protocol, "model": model})
    try:
        for chunk in client.chat_stream(_messages_for_chat(req)):
            if first_token_at is None:
                first_token_at = time.perf_counter()
            chunks.append(chunk)
            yield _ndjson({"type": "delta", "content": chunk})
        content = "".join(chunks)
        if not content:
            raise RuntimeError("Provider returned an empty response")
        first_token_ms = round(((first_token_at or time.perf_counter()) - started) * 1000, 2)
        _record_chat_success(
            req,
            content,
            provider,
            protocol,
            model,
            started,
            time_to_first_token_ms=first_token_ms,
        )
        yield _ndjson({"type": "done"})
    except Exception as error:
        message = _record_chat_failure(provider, protocol, model, started, error)
        yield _ndjson({"type": "error", "message": message})


@app.post("/chat/stream")
def chat_stream(req: ChatRequest):
    return StreamingResponse(
        _chat_stream(req),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@app.get("/api/soul", response_model=SoulDocument)
def read_soul():
    return SoulDocument(**get_soul_document())


@app.put("/api/soul", response_model=SoulDocument)
def update_soul(payload: SoulUpdateRequest):
    try:
        return SoulDocument(**save_soul(payload.content))
    except SoulValidationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.get("/api/soul/revisions", response_model=SoulRevisionList)
def read_soul_revisions():
    return SoulRevisionList(items=list_revisions())


@app.get("/api/soul/revisions/{revision_id}/diff", response_model=SoulDiff)
def read_soul_revision_diff(revision_id: int):
    try:
        return SoulDiff(revision_id=revision_id, diff=get_revision_diff(revision_id))
    except SoulRevisionNotFound as error:
        raise HTTPException(status_code=404, detail=str(error)) from error


@app.post("/api/soul/revisions/{revision_id}/restore", response_model=SoulDocument)
def restore_soul_revision(revision_id: int):
    try:
        return SoulDocument(**restore_revision(revision_id))
    except SoulRevisionNotFound as error:
        raise HTTPException(status_code=404, detail=str(error)) from error


@app.get("/api/evolution/status", response_model=EvolutionState)
def read_evolution_status():
    return get_evolution_status()


@app.post("/api/evolution/retry", response_model=EvolutionState, status_code=202)
def retry_evolution():
    if not start_evolution_background():
        raise HTTPException(status_code=409, detail="Evolution is already processing")
    return get_evolution_status()


@app.get("/api/weather", response_model=WeatherResponse)
def read_weather():
    try:
        return get_weather()
    except LiveDataUnavailable as error:
        emit_event(
            "system", "warning", "weather.failed", "Weather refresh failed",
            details={"error": str(error)}, entity_ref="weather",
        )
        raise HTTPException(status_code=503, detail=str(error)) from error


@app.get("/api/news", response_model=NewsResponse)
def read_news(
    scope: Literal["domestic", "world"] = "domestic",
    limit: int = Query(12, ge=1, le=50),
):
    try:
        return get_news(scope, limit)
    except LiveDataUnavailable as error:
        emit_event(
            "system", "warning", "news.failed", f"{scope.title()} news refresh failed",
            details={"scope": scope, "error": str(error)}, entity_ref=scope,
        )
        raise HTTPException(status_code=503, detail=str(error)) from error


@app.get("/api/providers/status", response_model=list[ProviderStatus])
def read_provider_statuses():
    return get_provider_statuses()


@app.get("/api/logs", response_model=LogPage)
def read_logs(
    category: Literal["chat", "screenshot", "memory", "soul", "evolution", "provider", "system"] | None = None,
    severity: Literal["info", "warning", "error"] | None = None,
    query: str | None = Query(default=None, max_length=500),
    cursor: str | None = None,
    limit: int = Query(50, ge=1, le=100),
):
    try:
        return query_logs(category=category, severity=severity, query=query, cursor=cursor, limit=limit)
    except InvalidLogCursor as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.get("/api/logs/export")
def download_logs(
    format: Literal["json", "text"] = "json",
    category: Literal["chat", "screenshot", "memory", "soul", "evolution", "provider", "system"] | None = None,
    severity: Literal["info", "warning", "error"] | None = None,
    query: str | None = Query(default=None, max_length=500),
):
    content, media_type = export_logs(format=format, category=category, severity=severity, query=query)
    extension = "json" if format == "json" else "txt"
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="jarvis-logs.{extension}"'},
    )


@app.post("/api/events", status_code=201)
def create_operational_event(payload: OperationalEvent):
    event_id = emit_event(
        payload.category, payload.severity, payload.source, payload.summary,
        details=payload.details, entity_ref=payload.entity_ref,
    )
    return {"id": event_id}


@app.get("/persona")
def persona():
    return get_persona_dimensions()


@app.post("/persona")
def update_persona(item: PersonaDimension):
    update_persona_dimension(item.dimension, item.score, item.description or "")
    return {"ok": True}


@app.get("/memory")
def memory(category: str = None, limit: int = 50):
    return get_memory_facts(category, limit)


@app.get("/chat/history")
def chat_history(limit: int = 20):
    return get_recent_chat_messages(limit)


@app.get("/api/settings", response_model=SettingsResponse)
def get_settings():
    return SettingsResponse(**get_all_settings())


@app.post("/api/settings", response_model=SettingsResponse)
def save_settings(payload: SettingsPayload):
    update = payload.model_dump(exclude_unset=True)
    result = update_settings(update)
    _sync_screenshot_job(result["screenshot_enabled"], result["screenshot_interval"])
    return SettingsResponse(**result)


@app.post("/api/models/discover", response_model=ModelDiscoveryResponse)
def discover_external_models(payload: ModelDiscoveryRequest):
    if payload.api_key is None:
        stored_key = get_setting("external_api_key", "").strip()
        environment_key = os.environ.get("JARVIS_EXTERNAL_API_KEY", "").strip()
        if not environment_key:
            environment_key = (
                os.environ.get("ANTHROPIC_API_KEY", "").strip()
                if payload.protocol == "anthropic"
                else os.environ.get("OPENAI_API_KEY", "").strip()
            )
        api_key = stored_key or environment_key
    else:
        api_key = payload.api_key.strip()
    client = ExternalApiClient(
        protocol=payload.protocol,
        base_url=payload.base_url,
        model="",
        api_key=api_key,
    )
    try:
        return ModelDiscoveryResponse(**client.discover_models())
    except ExternalApiError as error:
        message = str(error)
        status_code = 400 if "not configured" in message or "absolute HTTP" in message else 502
        raise HTTPException(status_code=status_code, detail=message) from error


@app.get("/api/reports", response_model=list[ReportRecord])
def list_reports(limit: int = 30):
    return reports_service.list_reports(limit)


@app.post("/api/reports/generate")
def generate_report(date: str | None = None):
    if date and not reports_service.validate_date(date):
        raise HTTPException(status_code=400, detail="Invalid date format")
    _, _, _, client = selected_text_client()
    text = reports_service.generate_daily_report_text(client, date)
    target = date or datetime.now().strftime("%Y-%m-%d")
    title = f"日报 {target}"
    summary = text[:200]
    return reports_service.save_report(target, title, summary, tags=["auto"], content=text)


@app.get("/api/knowledge", response_model=list[KnowledgeRecord])
def list_knowledge(category: str | None = None, limit: int = 100):
    return knowledge_service.list_knowledge(category, limit)


@app.get("/api/knowledge/{slug}")
def get_knowledge_item(slug: str):
    if not knowledge_service.validate_slug(slug):
        raise HTTPException(status_code=400, detail="Invalid slug format")
    item = knowledge_service.get_knowledge(slug)
    if not item:
        raise HTTPException(status_code=404, detail="Knowledge not found")
    return item


@app.post("/api/knowledge", response_model=KnowledgeRecord)
def save_knowledge(item: KnowledgeRecord):
    if not knowledge_service.validate_slug(item.slug):
        raise HTTPException(status_code=400, detail="Invalid slug format")
    return knowledge_service.save_knowledge(
        slug=item.slug,
        title=item.title,
        category=item.category or "",
        summary=item.summary or "",
        content=item.content or "",
        tags=item.tags.split(",") if item.tags else [],
    )
