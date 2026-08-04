from pydantic import BaseModel
from typing import List, Literal, Optional
from pydantic import Field


class ScreenshotRecord(BaseModel):
    id: Optional[int] = None
    timestamp: str
    image_path: Optional[str] = None
    window_title: Optional[str] = None
    process_name: Optional[str] = None
    vision_summary: Optional[str] = None
    created_at: str


class ChatMessage(BaseModel):
    id: Optional[int] = None
    role: str
    content: str
    context_json: Optional[str] = None
    created_at: str


class MemoryFact(BaseModel):
    id: Optional[int] = None
    category: str
    content: str
    confidence: int = 70
    source: Optional[str] = None
    created_at: str


class PersonaDimension(BaseModel):
    id: Optional[int] = None
    dimension: str
    score: int = 50
    description: Optional[str] = None
    updated_at: str


class VisionRequest(BaseModel):
    image_path: str
    prompt: Optional[str] = "描述这张屏幕截图，包括用户正在做什么、打开的软件、页面内容。"


class ChatRequest(BaseModel):
    message: str
    use_memory: bool = True
    use_recent_screenshots: int = 0


class ChatResponse(BaseModel):
    role: str = "assistant"
    content: str


class HealthResponse(BaseModel):
    status: str
    db_ok: bool
    ollama_ok: bool
    version: str = "0.1.0"
    current_model: Optional[str] = None
    available_models: List[dict] = []


class SettingsItem(BaseModel):
    key: str
    value: str


class SettingsPayload(BaseModel):
    ollama_url: Optional[str] = None
    vision_model: Optional[str] = None
    text_model: Optional[str] = None
    screenshot_enabled: Optional[bool] = None
    screenshot_interval: Optional[int] = None
    auto_start: Optional[bool] = None
    chat_provider: Optional[Literal["external", "local"]] = None
    external_api_protocol: Optional[Literal["openai", "anthropic"]] = None
    external_api_url: Optional[str] = None
    external_api_model: Optional[str] = None
    external_api_key: Optional[str] = None
    # Accepted for one-release migration from the former Kimi-only settings UI.
    kimi_api_key: Optional[str] = None


class SettingsResponse(BaseModel):
    ollama_url: str
    vision_model: str
    text_model: str
    screenshot_enabled: bool
    screenshot_interval: int
    auto_start: bool
    chat_provider: str
    external_api_protocol: str
    external_api_url: str
    external_api_model: str
    external_api_key_configured: bool


class ModelDiscoveryRequest(BaseModel):
    protocol: Literal["openai", "anthropic"]
    base_url: str
    api_key: Optional[str] = None


class ModelDiscoveryResponse(BaseModel):
    provider: str
    source: Literal["api", "catalog"]
    models: List[str]
    warning: Optional[str] = None


class ReportRecord(BaseModel):
    id: Optional[int] = None
    date: str
    title: str
    summary: Optional[str] = None
    tags: Optional[str] = None
    content: Optional[str] = None
    created_at: str
    updated_at: str


class KnowledgeRecord(BaseModel):
    id: Optional[int] = None
    slug: str
    title: str
    category: Optional[str] = None
    summary: Optional[str] = None
    content: Optional[str] = None
    tags: Optional[str] = None
    created_at: str
    updated_at: str


class SoulUpdateRequest(BaseModel):
    content: str


class SoulDocument(BaseModel):
    content: str
    core_hash: str
    updated_at: str


class SoulRevision(BaseModel):
    id: int
    created_at: str
    provider: Optional[str] = None
    source_start_id: Optional[int] = None
    source_end_id: Optional[int] = None
    summary: str
    old_hash: str
    new_hash: str
    status: Literal["pending", "applied", "restored", "failed"]


class SoulDiff(BaseModel):
    revision_id: int
    diff: str


class SoulRevisionList(BaseModel):
    items: List[SoulRevision] = Field(default_factory=list)
