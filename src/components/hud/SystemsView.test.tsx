import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SystemMetrics } from "@/hooks/useSystemMetrics";
import type { HealthStatus, NewsResponse, WeatherResponse } from "@/lib/api";
import { SystemsView } from "./SystemsView";

const api = vi.hoisted(() => ({
  getHealth: vi.fn(),
  getNews: vi.fn(),
  getWeather: vi.fn(),
}));
const electronInvoke = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));
vi.mock("@/lib/electron", () => ({ electronInvoke }));

function metrics(overrides: Partial<SystemMetrics> = {}): SystemMetrics {
  return {
    captured_at: "2026-07-31T12:30:00Z",
    source: "Windows PowerShell / WMI",
    unsupported: [],
    stale: false,
    error: null,
    cpu: { name: "Intel Test CPU", usage_pct: 37.4, temp_c: 54.2 },
    gpu: {
      name: "NVIDIA Test GPU",
      memory_total_bytes: 12_000_000_000,
      usage_pct: 18.6,
      temp_c: 49,
      provider: "nvidia-smi",
    },
    memory: { total_bytes: 32_000_000_000, used_bytes: 12_000_000_000, usage_pct: 37.5 },
    disks: [{
      device: "C:",
      name: "System",
      total_bytes: 1_000_000_000_000,
      used_bytes: 400_000_000_000,
      free_bytes: 600_000_000_000,
    }],
    network: {
      received_bytes: 5_000_000,
      sent_bytes: 2_000_000,
      receive_bps: 25_000,
      send_bps: 8_000,
    },
    processes: [{ pid: 4312, name: "jarvis-backend.exe", cpu_pct: 4.2, memory_bytes: 150_000_000 }],
    services: [{ name: "JarvisSvc", display_name: "Jarvis Backend Service", status: "Running", start_type: "Auto" }],
    cpuName: "Intel Test CPU",
    gpuName: "NVIDIA Test GPU",
    gpuRam: 12,
    cpuUsage: 37.4,
    gpuUsage: 18.6,
    cpuTemp: 54.2,
    memoryTotal: 32_000_000_000,
    memoryUsed: 12_000_000_000,
    memoryUsage: 37.5,
    networkRecv: 5_000_000,
    networkSent: 2_000_000,
    networkRecvSpeed: 25_000,
    networkSentSpeed: 8_000,
    diskTotal: 1_000_000_000_000,
    diskUsed: 400_000_000_000,
    diskUsage: 40,
    timestamp: Date.parse("2026-07-31T12:30:00Z"),
    ...overrides,
  };
}

const weather: WeatherResponse = {
  location: {
    city: "Shanghai",
    region: "Shanghai",
    country: "China",
    latitude: 31.23,
    longitude: 121.47,
  },
  current: {
    temperature_c: 29.3,
    apparent_c: 32.1,
    humidity_pct: 71,
    weather_code: 1,
    wind_kph: 12.4,
    is_day: true,
  },
  source: "IPWho + Open-Meteo",
  updated_at: "2026-07-31T12:25:00Z",
  stale: false,
  error: null,
};

const domestic: NewsResponse = {
  items: [{
    id: "cn-1",
    title: "Domestic verified headline",
    summary_zh: null,
    source: "中新网",
    published_at: "2026-07-31T11:00:00Z",
    url: "https://china.example.test/story",
  }],
  updated_at: "2026-07-31T12:00:00Z",
  stale: false,
  error: null,
};

const world: NewsResponse = {
  items: [{
    id: "world-1",
    title: "World verified headline",
    summary_zh: null,
    source: "China Daily World",
    published_at: "2026-07-31T10:00:00Z",
    url: "http://world.example.test/story",
  }],
  updated_at: "2026-07-31T12:00:00Z",
  stale: false,
  error: null,
};

const health: HealthStatus = {
  status: "ok",
  db_ok: true,
  ollama_ok: true,
  version: "0.1.0",
  current_model: "qwen-test",
  available_models: [],
};

const formatBytes = (value: number | null) => value == null ? "--" : `${value} B/s`;
const formatSize = (value: number | null) => value == null ? "--" : `${value} B`;

beforeEach(() => {
  vi.clearAllMocks();
  api.getWeather.mockResolvedValue(weather);
  api.getHealth.mockResolvedValue(health);
  api.getNews.mockImplementation((scope: "domestic" | "world") =>
    Promise.resolve(scope === "domestic" ? domestic : world));
});

describe("SystemsView", () => {
  it("renders truthful read-only system, backend, weather, and both news scopes", async () => {
    const { container } = render(
      <SystemsView metrics={metrics()} formatBytes={formatBytes} formatSize={formatSize} />,
    );

    expect(screen.getByText("SYSTEMS / READ ONLY")).toBeTruthy();
    expect(screen.getByText("Windows PowerShell / WMI")).toBeTruthy();
    expect(screen.getByText("Intel Test CPU")).toBeTruthy();
    expect(screen.getByText("NVIDIA Test GPU")).toBeTruthy();
    expect(screen.getByText("nvidia-smi")).toBeTruthy();
    expect(screen.getByText("jarvis-backend.exe")).toBeTruthy();
    expect(screen.getByText("JarvisSvc")).toBeTruthy();
    expect(screen.getByText("Running")).toBeTruthy();
    expect(await screen.findByText(/Shanghai/)).toBeTruthy();
    expect(screen.getByText(/IPWho \+ Open-Meteo/)).toBeTruthy();
    expect(screen.getByText("Domestic verified headline")).toBeTruthy();
    expect(screen.getByText("World verified headline")).toBeTruthy();
    expect(screen.getByText(/中新网/)).toBeTruthy();
    expect(screen.getByText(/China Daily World/)).toBeTruthy();
    expect(api.getNews).toHaveBeenCalledWith("domestic", 8);
    expect(api.getNews).toHaveBeenCalledWith("world", 8);

    fireEvent.click(screen.getByRole("button", { name: /Domestic verified headline/ }));
    fireEvent.click(screen.getByRole("button", { name: /World verified headline/ }));
    expect(electronInvoke).toHaveBeenNthCalledWith(1, "open-news", {
      url: "https://china.example.test/story",
    });
    expect(electronInvoke).toHaveBeenNthCalledWith(2, "open-news", {
      url: "http://world.example.test/story",
    });

    expect(container.querySelectorAll("input, textarea, select, [contenteditable='true']")).toHaveLength(0);
    expect(container.textContent).not.toMatch(/DEMO|武汉|Wuhan|114\.3|30\.2/);
  });

  it("makes stale, error, unsupported, and empty states explicit without invented values", async () => {
    api.getWeather.mockResolvedValue({
      ...weather,
      stale: true,
      error: "location timeout; showing last successful result",
    });
    api.getNews.mockImplementation((scope: "domestic" | "world") =>
      scope === "domestic"
        ? Promise.reject(new Error("domestic RSS unavailable"))
        : Promise.resolve({ ...world, stale: true, error: "world RSS cache is stale" }));
    api.getHealth.mockRejectedValue(new Error("backend health unavailable"));
    const unavailable = metrics({
      stale: true,
      error: "collector timed out",
      unsupported: ["gpu", "processes", "services"],
      cpu: null,
      gpu: null,
      memory: null,
      disks: [],
      network: null,
      processes: [],
      services: [],
    });

    const { container } = render(
      <SystemsView metrics={unavailable} formatBytes={formatBytes} formatSize={formatSize} />,
    );

    expect(screen.getByText(/collector timed out/)).toBeTruthy();
    expect(screen.getByText(/gpu.*processes.*services/)).toBeTruthy();
    expect(await screen.findByText(/location timeout/)).toBeTruthy();
    expect(await screen.findByText("domestic RSS unavailable")).toBeTruthy();
    expect(await screen.findByText(/world RSS cache is stale/)).toBeTruthy();
    expect(await screen.findByText("backend health unavailable")).toBeTruthy();
    expect(container.textContent).toContain("--");
    expect(container.textContent).not.toMatch(/DEMO|武汉|Wuhan|512\.0 GB|20\.0%/);

    await waitFor(() => expect(api.getHealth).toHaveBeenCalledOnce());
  });
});
