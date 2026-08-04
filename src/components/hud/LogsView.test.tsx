import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LogCategory, LogEntry, LogSeverity } from "@/lib/api";
import { HUDLayout } from "./HUDLayout";
import { LogsView } from "./LogsView";

const api = vi.hoisted(() => ({
  exportLogs: vi.fn(),
  getChatHistory: vi.fn(),
  getHealth: vi.fn(),
  getLogs: vi.fn(),
  getNews: vi.fn(),
  getProviderStatuses: vi.fn(),
  getSettings: vi.fn(),
  getWeather: vi.fn(),
  sendChatStream: vi.fn(),
  takeScreenshot: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));
vi.mock("@/hooks/useSystemMetrics", () => ({
  useSystemMetrics: () => ({
    metrics: {
      captured_at: "2026-07-31T12:00:00Z",
      source: "test collector",
      unsupported: ["cpu", "gpu", "memory", "disks", "network", "processes", "services"],
      stale: false,
      error: "test unavailable",
      cpu: null,
      gpu: null,
      memory: null,
      disks: [],
      network: null,
      processes: [],
      services: [],
      cpuName: "Unavailable",
      gpuName: "Unavailable",
      gpuRam: null,
      cpuUsage: Number.NaN,
      gpuUsage: Number.NaN,
      cpuTemp: null,
      memoryTotal: Number.NaN,
      memoryUsed: Number.NaN,
      memoryUsage: Number.NaN,
      networkRecv: Number.NaN,
      networkSent: Number.NaN,
      networkRecvSpeed: Number.NaN,
      networkSentSpeed: Number.NaN,
      diskTotal: Number.NaN,
      diskUsed: Number.NaN,
      diskUsage: Number.NaN,
      timestamp: Date.parse("2026-07-31T12:00:00Z"),
    },
    formatBytes: () => "--",
    formatSize: () => "--",
  }),
}));
vi.mock("@/lib/electron", () => ({ electronInvoke: vi.fn(), isElectron: () => false }));
vi.mock("./EnergyCore", () => ({ EnergyCore: () => <div>NEURAL CORE</div> }));
vi.mock("./HUDBackground", () => ({ HUDBackground: () => null }));

const categories: LogCategory[] = [
  "chat", "screenshot", "memory", "soul", "evolution", "provider", "system",
];
const severities: LogSeverity[] = ["info", "warning", "error"];

function entry(index: number, category: LogCategory, severity: LogSeverity): LogEntry {
  return {
    id: `${category}:${index}`,
    category,
    severity,
    timestamp: `2026-07-31T12:0${index}:00Z`,
    source: `${category}.source`,
    summary: `${category} summary ${index}`,
    details: { index, nested: { ok: true } },
    entity_ref: `ref-${index}`,
  };
}

const allEntries = categories.map((category, index) =>
  entry(index, category, severities[index % severities.length]));

const weather = {
  location: { city: "Shanghai", region: "Shanghai", country: "China", latitude: 31, longitude: 121 },
  current: {
    temperature_c: 28,
    apparent_c: 30,
    humidity_pct: 65,
    weather_code: 1,
    wind_kph: 10,
    is_day: true,
  },
  source: "Open-Meteo",
  updated_at: "2026-07-31T12:00:00Z",
  stale: false,
  error: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  api.getLogs.mockResolvedValue({ items: allEntries, next_cursor: "cursor-next" });
  api.exportLogs.mockImplementation(async (format: "json" | "text") => ({
    blob: new Blob([format]),
    filename: `jarvis-logs.${format === "json" ? "json" : "txt"}`,
  }));
  api.getChatHistory.mockResolvedValue([]);
  api.getHealth.mockResolvedValue({ status: "ok", db_ok: true, ollama_ok: true, version: "0.1.0" });
  api.getNews.mockResolvedValue({ items: [], updated_at: null, stale: false, error: null });
  api.getProviderStatuses.mockResolvedValue([]);
  api.getSettings.mockResolvedValue({
    ollama_url: "http://127.0.0.1:11434",
    vision_model: "qwen-vl",
    text_model: "qwen-local",
    screenshot_interval: 30,
    auto_start: false,
    chat_provider: "local",
    external_api_protocol: "openai",
    external_api_url: "https://api.openai.com/v1",
    external_api_model: "gpt-test",
    external_api_key_configured: false,
  });
  api.getWeather.mockResolvedValue(weather);
  api.sendChatStream.mockImplementation(async (_message, handlers) => handlers.onDelta("ok"));
  api.takeScreenshot.mockResolvedValue({});
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:test") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

describe("LogsView", () => {
  it("renders all categories, severities, structured details, and loading state", async () => {
    let resolvePage!: (value: { items: LogEntry[]; next_cursor: null }) => void;
    api.getLogs.mockReturnValueOnce(new Promise((resolve) => { resolvePage = resolve; }));
    const { container } = render(<LogsView />);

    expect(container.querySelector(".logs-stream")?.getAttribute("aria-busy")).toBe("true");
    const categorySelect = screen.getByRole("combobox", { name: "日志类别" });
    const severitySelect = screen.getByRole("combobox", { name: "日志级别" });
    expect(within(categorySelect).getAllByRole("option").map((option) => option.getAttribute("value")))
      .toEqual(["", ...categories]);
    expect(within(severitySelect).getAllByRole("option").map((option) => option.getAttribute("value")))
      .toEqual(["", ...severities]);

    resolvePage({ items: allEntries, next_cursor: null });
    expect(await screen.findByText("chat summary 0")).toBeTruthy();
    for (const category of categories) {
      expect(screen.getByText(`${category}.source`)).toBeTruthy();
    }
    for (const severity of severities) {
      expect(container.querySelector(`.severity-${severity}`)).toBeTruthy();
    }
    fireEvent.click(screen.getAllByText("结构化详情")[0]);
    expect(screen.getByText("REF: ref-0")).toBeTruthy();
    expect(container.querySelector("pre")?.textContent).toContain('"nested"');
  });

  it("applies filters, searches, refreshes, and walks cursor history with exact parameters", async () => {
    api.getLogs.mockImplementation(async (filters: { cursor?: string }) => ({
      items: filters.cursor ? [entry(9, "provider", "warning")] : allEntries,
      next_cursor: filters.cursor ? null : "cursor-next",
    }));
    render(<LogsView />);
    await screen.findByText("chat summary 0");

    fireEvent.change(screen.getByRole("combobox", { name: "日志类别" }), {
      target: { value: "provider" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "日志级别" }), {
      target: { value: "warning" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "搜索日志" }), {
      target: { value: "  quota  " },
    });
    expect(api.getLogs).not.toHaveBeenCalledWith(expect.objectContaining({ query: "quota" }));
    fireEvent.click(screen.getByRole("button", { name: "检索" }));
    await waitFor(() => expect(api.getLogs).toHaveBeenCalledWith({
      category: "provider",
      severity: "warning",
      query: "quota",
      cursor: undefined,
      limit: 50,
    }));

    fireEvent.click(screen.getByRole("button", { name: /下一页/ }));
    await waitFor(() => expect(api.getLogs).toHaveBeenCalledWith({
      category: "provider",
      severity: "warning",
      query: "quota",
      cursor: "cursor-next",
      limit: 50,
    }));
    fireEvent.click(screen.getByRole("button", { name: /上一页/ }));
    await waitFor(() => expect(api.getLogs.mock.calls.at(-1)?.[0]).toEqual({
      category: "provider",
      severity: "warning",
      query: "quota",
      cursor: undefined,
      limit: 50,
    }));

    const callsBeforeRefresh = api.getLogs.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "刷新日志" }));
    await waitFor(() => expect(api.getLogs.mock.calls.length).toBeGreaterThan(callsBeforeRefresh));
    expect(api.getLogs.mock.calls.at(-1)?.[0]).toEqual({
      category: "provider",
      severity: "warning",
      query: "quota",
      cursor: undefined,
      limit: 50,
    });
  });

  it("exports JSON and text using only the current applied filters", async () => {
    render(<LogsView />);
    await screen.findByText("chat summary 0");
    fireEvent.change(screen.getByRole("combobox", { name: "日志类别" }), {
      target: { value: "system" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "日志级别" }), {
      target: { value: "error" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "搜索日志" }), {
      target: { value: "offline" },
    });
    fireEvent.click(screen.getByRole("button", { name: "检索" }));

    fireEvent.click(screen.getByRole("button", { name: /JSON/ }));
    await waitFor(() => expect(api.exportLogs).toHaveBeenCalledWith("json", {
      category: "system",
      severity: "error",
      query: "offline",
    }));
    fireEvent.click(screen.getByRole("button", { name: /TEXT/ }));
    await waitFor(() => expect(api.exportLogs).toHaveBeenCalledWith("text", {
      category: "system",
      severity: "error",
      query: "offline",
    }));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  });

  it("shows empty, load error, and export error states", async () => {
    api.getLogs.mockResolvedValueOnce({ items: [], next_cursor: null });
    const first = render(<LogsView />);
    expect(await screen.findByText("当前筛选条件下没有日志")).toBeTruthy();
    first.unmount();

    api.getLogs.mockRejectedValueOnce(new Error("log backend offline"));
    const second = render(<LogsView />);
    expect(await screen.findByText("log backend offline")).toBeTruthy();
    second.unmount();

    api.getLogs.mockResolvedValueOnce({ items: [], next_cursor: null });
    api.exportLogs.mockRejectedValueOnce(new Error("export denied"));
    render(<LogsView />);
    await screen.findByText("当前筛选条件下没有日志");
    fireEvent.click(screen.getByRole("button", { name: /JSON/ }));
    expect(await screen.findByText("export denied")).toBeTruthy();
  });

  it("keeps applied filters mounted while switching away from LOGS and back", async () => {
    const { container } = render(<HUDLayout />);
    fireEvent.click(screen.getByRole("button", { name: "LOGS" }));
    const logsSection = container.querySelectorAll<HTMLElement>(".hud-view")[3];
    const category = within(logsSection).getByRole("combobox", { name: "日志类别" });
    const severity = within(logsSection).getByRole("combobox", { name: "日志级别" });
    fireEvent.change(category, { target: { value: "soul" } });
    fireEvent.change(severity, { target: { value: "error" } });
    fireEvent.change(within(logsSection).getByRole("textbox", { name: "搜索日志" }), {
      target: { value: "revision" },
    });
    fireEvent.click(within(logsSection).getByRole("button", { name: "检索" }));
    await waitFor(() => expect(api.getLogs).toHaveBeenCalledWith(expect.objectContaining({
      category: "soul",
      severity: "error",
      query: "revision",
    })));

    fireEvent.click(screen.getByRole("button", { name: "NEURAL" }));
    expect(logsSection.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "LOGS" }));
    expect(logsSection.getAttribute("aria-hidden")).toBe("false");
    expect((category as HTMLSelectElement).value).toBe("soul");
    expect((severity as HTMLSelectElement).value).toBe("error");
    expect((within(logsSection).getByRole("textbox", { name: "搜索日志" }) as HTMLInputElement).value)
      .toBe("revision");
  });
});
