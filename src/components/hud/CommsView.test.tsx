import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UseJarvisChatReturn } from "./hooks/useJarvisChat";
import { CommsView } from "./CommsView";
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

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));
vi.mock("@/hooks/useSystemMetrics", () => ({
  useSystemMetrics: () => ({
    metrics: {
      captured_at: "2026-07-31T12:00:00Z",
      source: "test collector",
      unsupported: [],
      stale: false,
      error: null,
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
  electronInvoke: vi.fn(),
  isElectron: () => false,
}));
vi.mock("./EnergyCore", () => ({ EnergyCore: () => <div>NEURAL CORE</div> }));
vi.mock("./HUDBackground", () => ({ HUDBackground: () => null }));

const settings = {
  ollama_url: "http://127.0.0.1:11434",
  vision_model: "qwen-vl",
  text_model: "qwen-local",
  screenshot_interval: 30,
  auto_start: false,
  chat_provider: "external",
  external_api_protocol: "openai",
  external_api_url: "https://api.moonshot.cn/v1",
  external_api_model: "moonshot-v1-8k",
  external_api_key_configured: true,
};

const health = {
  status: "ok",
  db_ok: true,
  ollama_ok: true,
  version: "0.1.0",
  current_model: "qwen-local",
  available_models: [],
};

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

const providerEvents = [{
  id: "event:selected",
  category: "provider" as const,
  severity: "info" as const,
  timestamp: "2026-07-31T12:00:00Z",
  source: "provider.selected",
  summary: "Selected external for chat",
  details: { provider: "external", protocol: "openai", model: "moonshot-v1-8k", operation: "chat", latency_ms: 87.4 },
  entity_ref: "external",
}, {
  id: "event:error",
  category: "provider" as const,
  severity: "warning" as const,
  timestamp: "2026-07-31T11:59:00Z",
  source: "provider.failed",
  summary: "External chat request failed",
  details: { provider: "external", protocol: "openai", model: "moonshot-v1-8k", error: "quota exceeded" },
  entity_ref: null,
}];

function chatStub(): UseJarvisChatReturn {
  return {
    messages: [{
      id: "message-1",
      role: "assistant",
      content: "Secure link established",
      displayContent: "Secure link established",
      timestamp: new Date("2026-07-31T12:00:00Z"),
    }],
    input: "",
    setInput: vi.fn(),
    isLoading: false,
    status: "ONLINE",
    setStatus: vi.fn(),
    handleSend: vi.fn(async () => {}),
    handleKeyDown: vi.fn(),
    handleCoreClick: vi.fn(async () => {}),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getSettings.mockResolvedValue(settings);
  api.getHealth.mockResolvedValue(health);
  api.getProviderStatuses.mockResolvedValue([{
    name: "external",
    healthy: true,
    latency_ms: 87.4,
    last_success_at: "2026-07-31T12:00:00Z",
    error: null,
  }]);
  api.getLogs.mockResolvedValue({ items: providerEvents, next_cursor: null });
  api.getChatHistory.mockResolvedValue([{
    id: 7,
    role: "assistant",
    content: "Existing shared history",
    created_at: "2026-07-31T11:50:00Z",
  }]);
  api.getNews.mockResolvedValue({ items: [], updated_at: null, stale: false, error: null });
  api.getWeather.mockResolvedValue(weather);
  api.sendChatStream.mockImplementation(async (_message, handlers) => handlers.onDelta("A"));
  api.takeScreenshot.mockResolvedValue({});
});

describe("CommsView", () => {
  it("renders selected provider, model, health, latency, and explicit error history", async () => {
    render(<CommsView chat={chatStub()} />);

    expect(screen.getByText("COMMS / LINK CONTROL")).toBeTruthy();
    expect(await screen.findAllByText("external")).not.toHaveLength(0);
    expect(screen.getByText("moonshot-v1-8k")).toBeTruthy();
    expect(screen.getAllByText("87 ms")).toHaveLength(2);
    expect(screen.getByText("External chat request failed")).toBeTruthy();
    expect(screen.getByText("quota exceeded")).toBeTruthy();
    expect(screen.getByText("Secure link established")).toBeTruthy();
    expect(api.getLogs).toHaveBeenCalledWith({ category: "provider", limit: 30 });
  });

  it("keeps empty and failed provider state visible without pretending it is healthy", async () => {
    api.getSettings.mockRejectedValue(new Error("settings offline"));
    api.getHealth.mockRejectedValue(new Error("health offline"));
    api.getProviderStatuses.mockRejectedValue(new Error("provider API unavailable"));
    api.getLogs.mockResolvedValue({ items: [], next_cursor: null });

    const { container } = render(<CommsView chat={chatStub()} />);

    expect(await screen.findByText(/settings offline/)).toBeTruthy();
    expect(screen.getByText("COMMS / LINK CONTROL")).toBeTruthy();
    expect(container.textContent).toContain("不可用");
    expect(container.textContent).toContain("状态未知");
    expect(container.textContent).not.toContain("87 ms");
    expect(container.querySelector(".nominal")).toBeNull();
  });

  it("shares input and messages across mounted NEURAL and COMMS views", async () => {
    const { container } = render(<HUDLayout />);
    const neural = container.querySelectorAll<HTMLElement>(".hud-view")[0];
    const comms = container.querySelectorAll<HTMLElement>(".hud-view")[2];
    expect(neural.getAttribute("aria-hidden")).toBe("false");
    expect(comms.getAttribute("aria-hidden")).toBe("true");
    await waitFor(() => expect(within(neural).getByText("Existing shared history")).toBeTruthy());

    const neuralInput = within(neural).getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(neuralInput, { target: { value: "persist this command" } });
    expect(neuralInput.value).toBe("persist this command");
    expect((within(comms).getByRole("textbox", { hidden: true }) as HTMLTextAreaElement).value)
      .toBe("persist this command");

    fireEvent.click(screen.getByRole("button", { name: "COMMS" }));
    expect(neural.getAttribute("aria-hidden")).toBe("true");
    expect(comms.getAttribute("aria-hidden")).toBe("false");
    expect((within(comms).getByRole("textbox") as HTMLTextAreaElement).value).toBe("persist this command");

    fireEvent.click(within(comms).getByRole("button", { name: "发送" }));
    await waitFor(() => expect(api.sendChatStream).toHaveBeenCalledWith(
      "persist this command",
      expect.objectContaining({ onDelta: expect.any(Function) }),
    ));
    expect(within(neural).getByText("persist this command")).toBeTruthy();
    expect(within(comms).getByText("persist this command")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "NEURAL" }));
    expect(neural.getAttribute("aria-hidden")).toBe("false");
    expect(comms.getAttribute("aria-hidden")).toBe("true");
    expect(within(neural).getByText("persist this command")).toBeTruthy();
  });
});
