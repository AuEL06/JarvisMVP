import { getElectronApiToken } from "./electron";

const API_BASE = import.meta.env.VITE_JARVIS_API_URL || "http://127.0.0.1:8765";
let apiTokenPromise: Promise<string | null> | null = null;

async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  apiTokenPromise ??= getElectronApiToken();
  const token = await apiTokenPromise;
  const headers = new Headers(init.headers);
  if (token) headers.set("X-Jarvis-Token", token);
  return fetch(input, { ...init, headers });
}

export interface HealthStatus {
  status: string;
  db_ok: boolean;
  ollama_ok: boolean;
  version: string;
  current_model?: string | null;
  available_models?: Array<Record<string, unknown>>;
}

export interface WeatherResponse {
  location: {
    city: string;
    region: string;
    country: string;
    latitude: number;
    longitude: number;
  };
  current: {
    temperature_c: number;
    apparent_c: number;
    humidity_pct: number;
    weather_code: number;
    wind_kph: number;
    is_day: boolean;
  };
  source: string;
  updated_at: string;
  stale: boolean;
  error: string | null;
}

export interface NewsItem {
  id: string;
  title: string;
  summary_zh: string | null;
  source: string;
  published_at: string | null;
  url: string;
}

export interface NewsResponse {
  items: NewsItem[];
  updated_at: string | null;
  stale: boolean;
  error: string | null;
}

export interface ProviderStatus {
  name: string;
  healthy: boolean;
  latency_ms: number | null;
  last_success_at: string | null;
  error: string | null;
}

export type LogCategory = "chat" | "screenshot" | "memory" | "soul" | "evolution" | "provider" | "system";
export type LogSeverity = "info" | "warning" | "error";

export interface LogEntry {
  id: string;
  category: LogCategory;
  severity: LogSeverity;
  timestamp: string;
  source: string;
  summary: string;
  details: Record<string, unknown> | null;
  entity_ref: string | null;
}

export interface LogPage {
  items: LogEntry[];
  next_cursor: string | null;
}

export interface LogFilters {
  category?: LogCategory;
  severity?: LogSeverity;
  query?: string;
  cursor?: string;
  limit?: number;
}

export interface ScreenshotRecord {
  id: number;
  timestamp: string;
  image_path: string;
  window_title: string;
  process_name: string;
  vision_summary: string;
}

export interface ChatResponse {
  role: string;
  content: string;
}

export interface ChatStreamMetadata {
  provider: "external" | "local";
  protocol: "openai" | "anthropic" | "ollama";
  model: string;
}

type ChatStreamEvent =
  | ({ type: "start" } & ChatStreamMetadata)
  | { type: "delta"; content: string }
  | { type: "done" }
  | { type: "error"; message: string };

export interface PersonaDimension {
  id: number;
  dimension: string;
  score: number;
  description: string;
  updated_at: string;
}

export async function getHealth(): Promise<HealthStatus> {
  const resp = await apiFetch(`${API_BASE}/health`);
  if (!resp.ok) throw new Error("健康检查失败");
  return resp.json();
}

async function apiError(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as { detail?: string };
    return body.detail || fallback;
  } catch {
    return fallback;
  }
}

export async function getWeather(): Promise<WeatherResponse> {
  const response = await apiFetch(`${API_BASE}/api/weather`);
  if (!response.ok) throw new Error(await apiError(response, "天气数据不可用"));
  return response.json();
}

export async function getNews(
  scope: "domestic" | "world" = "domestic",
  limit = 12,
): Promise<NewsResponse> {
  const params = new URLSearchParams({ scope, limit: String(limit) });
  const response = await apiFetch(`${API_BASE}/api/news?${params}`);
  if (!response.ok) throw new Error(await apiError(response, "新闻数据不可用"));
  return response.json();
}

export async function getProviderStatuses(): Promise<ProviderStatus[]> {
  const response = await apiFetch(`${API_BASE}/api/providers/status`);
  if (!response.ok) throw new Error(await apiError(response, "提供方状态不可用"));
  return response.json();
}

function logParams(filters: LogFilters) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return params;
}

export async function getLogs(filters: LogFilters = {}): Promise<LogPage> {
  const params = logParams(filters);
  const response = await apiFetch(`${API_BASE}/api/logs?${params}`);
  if (!response.ok) throw new Error(await apiError(response, "日志数据不可用"));
  return response.json();
}

export async function exportLogs(
  format: "json" | "text",
  filters: Pick<LogFilters, "category" | "severity" | "query"> = {},
): Promise<{ blob: Blob; filename: string }> {
  const params = logParams(filters);
  params.set("format", format);
  const response = await apiFetch(`${API_BASE}/api/logs/export?${params}`);
  if (!response.ok) throw new Error(await apiError(response, "日志导出失败"));
  const disposition = response.headers.get("content-disposition") || "";
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] || `jarvis-logs.${format === "json" ? "json" : "txt"}`;
  return { blob: await response.blob(), filename };
}

export async function takeScreenshot(): Promise<ScreenshotRecord> {
  const resp = await apiFetch(`${API_BASE}/screenshot`, { method: "POST" });
  if (!resp.ok) throw new Error("截图失败");
  return resp.json();
}

export async function sendChat(message: string): Promise<ChatResponse> {
  const resp = await apiFetch(`${API_BASE}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  if (!resp.ok) throw new Error("发送消息失败");
  return resp.json();
}

export async function sendChatStream(
  message: string,
  handlers: {
    onStart?: (metadata: ChatStreamMetadata) => void;
    onDelta: (content: string) => void;
  },
): Promise<void> {
  const response = await apiFetch(`${API_BASE}/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  if (!response.ok) throw new Error(await apiError(response, "发送消息失败"));
  if (!response.body) throw new Error("当前运行环境不支持流式响应");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;

  const consumeLine = (line: string) => {
    if (!line.trim()) return;
    let event: ChatStreamEvent;
    try {
      event = JSON.parse(line) as ChatStreamEvent;
    } catch {
      throw new Error("后端返回了无效的流式数据");
    }
    if (event.type === "start") handlers.onStart?.({
      provider: event.provider,
      protocol: event.protocol,
      model: event.model,
    });
    if (event.type === "delta") handlers.onDelta(event.content);
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "done") completed = true;
  };

  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    lines.forEach(consumeLine);
    if (done) break;
  }
  consumeLine(buffer);
  if (!completed) throw new Error("流式响应在完成前中断");
}

export async function getPersona(): Promise<PersonaDimension[]> {
  const resp = await apiFetch(`${API_BASE}/persona`);
  if (!resp.ok) throw new Error("获取画像失败");
  return resp.json();
}

export async function updatePersona(
  dimension: string,
  score: number,
  description: string
): Promise<{ ok: boolean }> {
  const resp = await apiFetch(`${API_BASE}/persona`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dimension, score, description }),
  });
  if (!resp.ok) throw new Error("更新画像失败");
  return resp.json();
}

export interface JarvisSettings {
  ollama_url: string;
  vision_model: string;
  text_model: string;
  screenshot_enabled: boolean;
  screenshot_interval: number;
  auto_start: boolean;
  chat_provider: "external" | "local";
  external_api_protocol: "openai" | "anthropic";
  external_api_url: string;
  external_api_model: string;
  external_api_key_configured: boolean;
}

export type JarvisSettingsUpdate = Partial<Omit<JarvisSettings, "external_api_key_configured">> & {
  external_api_key?: string;
};

export interface ModelDiscoveryRequest {
  protocol: "openai" | "anthropic";
  base_url: string;
  api_key?: string;
}

export interface ModelDiscoveryResult {
  provider: string;
  source: "api" | "catalog";
  models: string[];
  warning: string | null;
}

export interface SoulDocument {
  content: string;
  core_hash: string;
  updated_at: string;
}

export interface SoulRevision {
  id: number;
  created_at: string;
  provider: string | null;
  source_start_id: number | null;
  source_end_id: number | null;
  summary: string;
  old_hash: string;
  new_hash: string;
  status: "pending" | "applied" | "restored" | "failed";
}

export interface EvolutionState {
  state: "idle" | "processing" | "complete" | "skipped" | "failed";
  last_processed_id: number;
  pending_count: number;
  provider: string | null;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

export async function getMemory(category?: string, limit?: number): Promise<any[]> {
  const params = new URLSearchParams();
  if (category) params.append("category", category);
  if (limit !== undefined) params.append("limit", String(limit));
  const resp = await apiFetch(`${API_BASE}/memory?${params.toString()}`);
  if (!resp.ok) throw new Error("获取记忆失败");
  return resp.json();
}

export async function getChatHistory(limit?: number): Promise<any[]> {
  const params = new URLSearchParams();
  if (limit !== undefined) params.append("limit", String(limit));
  const resp = await apiFetch(`${API_BASE}/chat/history?${params.toString()}`);
  if (!resp.ok) throw new Error("获取聊天记录失败");
  return resp.json();
}

export async function getSettings(): Promise<JarvisSettings> {
  const resp = await apiFetch(`${API_BASE}/api/settings`);
  if (!resp.ok) throw new Error("获取设置失败");
  return resp.json();
}

export async function saveSettings(settings: JarvisSettingsUpdate): Promise<JarvisSettings> {
  const resp = await apiFetch(`${API_BASE}/api/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  if (!resp.ok) throw new Error("保存设置失败");
  return resp.json();
}

export async function discoverExternalModels(
  request: ModelDiscoveryRequest,
): Promise<ModelDiscoveryResult> {
  const response = await apiFetch(`${API_BASE}/api/models/discover`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new Error(await apiError(response, "模型检测失败"));
  return response.json();
}

export async function getSoul(): Promise<SoulDocument> {
  const response = await apiFetch(`${API_BASE}/api/soul`);
  if (!response.ok) throw new Error(await apiError(response, "灵魂文件不可用"));
  return response.json();
}

export async function saveSoul(content: string): Promise<SoulDocument> {
  const response = await apiFetch(`${API_BASE}/api/soul`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!response.ok) throw new Error(await apiError(response, "保存灵魂失败"));
  return response.json();
}

export async function getSoulRevisions(): Promise<SoulRevision[]> {
  const response = await apiFetch(`${API_BASE}/api/soul/revisions`);
  if (!response.ok) throw new Error(await apiError(response, "灵魂版本不可用"));
  const result = await response.json() as { items: SoulRevision[] };
  return result.items;
}

export async function getSoulRevisionDiff(revisionId: number): Promise<string> {
  const response = await apiFetch(`${API_BASE}/api/soul/revisions/${revisionId}/diff`);
  if (!response.ok) throw new Error(await apiError(response, "版本差异不可用"));
  const result = await response.json() as { revision_id: number; diff: string };
  return result.diff;
}

export async function restoreSoulRevision(revisionId: number): Promise<SoulDocument> {
  const response = await apiFetch(`${API_BASE}/api/soul/revisions/${revisionId}/restore`, { method: "POST" });
  if (!response.ok) throw new Error(await apiError(response, "恢复灵魂版本失败"));
  return response.json();
}

export async function getEvolutionStatus(): Promise<EvolutionState> {
  const response = await apiFetch(`${API_BASE}/api/evolution/status`);
  if (!response.ok) throw new Error(await apiError(response, "演化状态不可用"));
  return response.json();
}

export async function retryEvolution(): Promise<EvolutionState> {
  const response = await apiFetch(`${API_BASE}/api/evolution/retry`, { method: "POST" });
  if (!response.ok) throw new Error(await apiError(response, "无法重试灵魂演化"));
  return response.json();
}
