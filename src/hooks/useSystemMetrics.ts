import { useEffect, useRef, useState } from "react";
import { electronInvoke, isElectron } from "../lib/electron";

export interface ProcessInfo {
  pid: number;
  name: string;
  cpu_pct: number | null;
  memory_bytes: number | null;
}

export interface ServiceInfo {
  name: string;
  display_name: string;
  status: string;
  start_type: string | null;
}

export interface SystemMetrics {
  captured_at: string;
  source: string;
  unsupported: string[];
  stale: boolean;
  error: string | null;
  cpu: { name: string; usage_pct: number | null; temp_c: number | null } | null;
  gpu: {
    name: string;
    memory_total_bytes: number | null;
    usage_pct: number | null;
    temp_c: number | null;
    provider: string;
  } | null;
  memory: { total_bytes: number | null; used_bytes: number | null; usage_pct: number | null } | null;
  disks: Array<{
    device: string;
    name: string | null;
    total_bytes: number | null;
    used_bytes: number | null;
    free_bytes: number | null;
  }>;
  network: {
    received_bytes: number | null;
    sent_bytes: number | null;
    receive_bps: number | null;
    send_bps: number | null;
  } | null;
  processes: ProcessInfo[];
  services: ServiceInfo[];

  // Compatibility readouts used by the existing overview until SYSTEMS adopts the nested contract.
  cpuName: string;
  gpuName: string;
  gpuRam: number | null;
  cpuUsage: number;
  gpuUsage: number;
  cpuTemp: number | null;
  memoryTotal: number;
  memoryUsed: number;
  memoryUsage: number;
  networkRecv: number;
  networkSent: number;
  networkRecvSpeed: number;
  networkSentSpeed: number;
  diskTotal: number;
  diskUsed: number;
  diskUsage: number;
  timestamp: number;
}

type MetricsPayload = Omit<
  SystemMetrics,
  | "cpuName"
  | "gpuName"
  | "gpuRam"
  | "cpuUsage"
  | "gpuUsage"
  | "cpuTemp"
  | "memoryTotal"
  | "memoryUsed"
  | "memoryUsage"
  | "networkRecv"
  | "networkSent"
  | "networkRecvSpeed"
  | "networkSentSpeed"
  | "diskTotal"
  | "diskUsed"
  | "diskUsage"
  | "timestamp"
>;

const UNKNOWN = Number.NaN;
const UNSUPPORTED = ["cpu", "gpu", "memory", "disks", "network", "processes", "services"];

function unavailableMetrics(error: string): SystemMetrics {
  const capturedAt = new Date().toISOString();
  return normalizeMetrics(
    {
      captured_at: capturedAt,
      source: "Browser environment",
      unsupported: UNSUPPORTED,
      stale: false,
      error,
      cpu: null,
      gpu: null,
      memory: null,
      disks: [],
      network: null,
      processes: [],
      services: [],
    },
    null,
  );
}

function normalizeMetrics(
  raw: MetricsPayload,
  speeds: { receive: number | null; send: number | null } | null,
): SystemMetrics {
  const disk = raw.disks[0] ?? null;
  const diskUsage =
    disk?.used_bytes != null && disk.total_bytes
      ? (disk.used_bytes / disk.total_bytes) * 100
      : null;
  const received = raw.network?.received_bytes ?? null;
  const sent = raw.network?.sent_bytes ?? null;
  const receiveSpeed = speeds?.receive ?? null;
  const sendSpeed = speeds?.send ?? null;
  const network = raw.network
    ? { ...raw.network, receive_bps: receiveSpeed, send_bps: sendSpeed }
    : null;

  return {
    ...raw,
    network,
    cpuName: raw.cpu?.name ?? "Unavailable",
    gpuName: raw.gpu?.name ?? "Unavailable",
    gpuRam: raw.gpu?.memory_total_bytes != null ? raw.gpu.memory_total_bytes / 1_000_000_000 : null,
    cpuUsage: raw.cpu?.usage_pct ?? UNKNOWN,
    gpuUsage: raw.gpu?.usage_pct ?? UNKNOWN,
    cpuTemp: raw.cpu?.temp_c ?? null,
    memoryTotal: raw.memory?.total_bytes ?? UNKNOWN,
    memoryUsed: raw.memory?.used_bytes ?? UNKNOWN,
    memoryUsage: raw.memory?.usage_pct ?? UNKNOWN,
    networkRecv: received ?? UNKNOWN,
    networkSent: sent ?? UNKNOWN,
    networkRecvSpeed: receiveSpeed ?? UNKNOWN,
    networkSentSpeed: sendSpeed ?? UNKNOWN,
    diskTotal: disk?.total_bytes ?? UNKNOWN,
    diskUsed: disk?.used_bytes ?? UNKNOWN,
    diskUsage: diskUsage ?? UNKNOWN,
    timestamp: Date.parse(raw.captured_at),
  };
}

function formatBytes(bytes: number | null) {
  if (bytes == null || !Number.isFinite(bytes)) return "--";
  if (bytes === 0) return "0 B/s";
  const units = ["B/s", "KB/s", "MB/s", "GB/s"];
  const index = Math.min(Math.max(Math.floor(Math.log10(bytes) / 3), 0), units.length - 1);
  return `${(bytes / 10 ** (index * 3)).toFixed(1)} ${units[index]}`;
}

function formatSize(bytes: number | null) {
  if (bytes == null || !Number.isFinite(bytes)) return "--";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.max(Math.floor(Math.log10(bytes) / 3), 0), units.length - 1);
  return `${(bytes / 10 ** (index * 3)).toFixed(1)} ${units[index]}`;
}

export function useSystemMetrics(refreshMs = 2000) {
  const [metrics, setMetrics] = useState<SystemMetrics>(() =>
    unavailableMetrics(isElectron() ? "Waiting for the first system snapshot" : "Electron metrics are unavailable"),
  );
  const previousNetwork = useRef<{ received: number; sent: number; timestamp: number } | null>(null);

  useEffect(() => {
    let cancelled = false;

    const tick = async () => {
      if (!isElectron()) return;
      try {
        const raw = (await electronInvoke("system-metrics")) as MetricsPayload | null;
        if (!raw || cancelled) return;
        const timestamp = Date.parse(raw.captured_at);
        const received = raw.network?.received_bytes;
        const sent = raw.network?.sent_bytes;
        const previous = previousNetwork.current;
        let speeds: { receive: number | null; send: number | null } | null = null;
        if (
          previous &&
          received != null &&
          sent != null &&
          Number.isFinite(timestamp) &&
          timestamp > previous.timestamp
        ) {
          const seconds = (timestamp - previous.timestamp) / 1000;
          speeds = {
            receive: Math.max(0, (received - previous.received) / seconds),
            send: Math.max(0, (sent - previous.sent) / seconds),
          };
        }
        if (received != null && sent != null && Number.isFinite(timestamp)) {
          previousNetwork.current = { received, sent, timestamp };
        }
        setMetrics(normalizeMetrics(raw, speeds));
      } catch (error) {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : String(error);
        setMetrics((previous) =>
          previous.cpu || previous.gpu || previous.memory
            ? { ...previous, stale: true, error: message }
            : unavailableMetrics(message),
        );
      }
    };

    void tick();
    const interval = window.setInterval(tick, refreshMs);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [refreshMs]);

  return { metrics, formatBytes, formatSize };
}
