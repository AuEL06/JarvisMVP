import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPanel } from "./ChatPanel";
import { EnergyCore } from "./EnergyCore";
import { HUDLayout } from "./HUDLayout";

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
const electronInvoke = vi.hoisted(() => vi.fn());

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
      error: "unavailable in test",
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
vi.mock("@/lib/electron", () => ({
  electronInvoke,
  isElectron: () => true,
}));
vi.mock("./HUDBackground", () => ({ HUDBackground: () => null }));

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
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  api.getChatHistory.mockResolvedValue([]);
  api.getHealth.mockResolvedValue({ status: "ok", db_ok: true, ollama_ok: false, version: "0.1.0" });
  api.getLogs.mockResolvedValue({ items: [], next_cursor: null });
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
});

describe("HUD final routing", () => {
  it("keeps four distinct views mounted while routing visibility", async () => {
    const { container } = render(<HUDLayout />);
    const views = [...container.querySelectorAll<HTMLElement>(".hud-view")];
    expect(views).toHaveLength(4);
    expect(within(views[0]).getByText(/通信频道待命/)).toBeTruthy();
    expect(within(views[1]).getByText("SYSTEMS / READ ONLY")).toBeTruthy();
    expect(within(views[2]).getByText("COMMS / LINK CONTROL")).toBeTruthy();
    expect(within(views[3]).getByText("LOG STREAM / NORMALIZED")).toBeTruthy();

    for (const [index, label] of ["NEURAL", "SYSTEMS", "COMMS", "LOGS"].entries()) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      views.forEach((view, viewIndex) => {
        expect(view.isConnected).toBe(true);
        expect(view.getAttribute("aria-hidden")).toBe(String(viewIndex !== index));
      });
    }
  });

  it("renders a truthful empty chat instead of demo conversation content", () => {
    const { container } = render(
      <ChatPanel
        messages={[]}
        input=""
        setInput={vi.fn()}
        isLoading={false}
        onSend={vi.fn()}
        onKeyDown={vi.fn()}
      />,
    );
    expect(screen.getByRole("status").textContent).toMatch(/通信频道待命.*暂无历史消息/);
    expect(container.querySelectorAll(".message-block")).toHaveLength(0);
    expect(container.textContent).not.toMatch(/GPT-1|GPT-4|demo-user|demo-jarvis/);
  });

  it("uses state labels in the energy core without fixed telemetry values", () => {
    const { container, rerender } = render(<EnergyCore status="ONLINE" />);
    expect(container.textContent).toContain("READY");
    expect(container.textContent).toContain("IDLE");
    expect(container.textContent).toContain("SYSTEM ONLINE");
    expect(container.textContent).not.toMatch(/\b\d+(?:\.\d+)?\s*(?:%|°C|MB|GB)\b/);

    rerender(<EnergyCore status="ANALYZING..." isSpeaking />);
    expect(container.textContent).toContain("BUSY");
    expect(container.textContent).toContain("ACTIVE");
    expect(container.textContent).not.toMatch(/\b(?:63|78|42|100)%\b/);
  });

  it("keeps all tabs and window commands available at an 800 by 600 viewport", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 800 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
    render(<HUDLayout />);

    for (const label of ["NEURAL", "SYSTEMS", "COMMS", "LOGS"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    for (const label of ["设置", "最小化", "关闭"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }

    expect(screen.getByRole("navigation", { name: "主视图" }).children).toHaveLength(4);
  });
});
