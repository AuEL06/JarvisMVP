import { Activity, ArrowDown, ArrowUp, Cpu, HardDrive, Thermometer } from "lucide-react";
import { cn } from "../../lib/utils";
import type { SystemMetrics } from "../../hooks/useSystemMetrics";

interface SystemMonitorProps {
  metrics: SystemMetrics;
  formatBytes: (bytes: number) => string;
  formatSize: (bytes: number) => string;
}

function MetricBar({ value, color = "primary" }: { value: number; color?: "primary" | "orange" | "danger" }) {
  const colorClass =
    color === "orange"
      ? "bg-gradient-to-r from-jarvis-orange/80 to-jarvis-orange"
      : color === "danger"
      ? "bg-gradient-to-r from-jarvis-danger/80 to-jarvis-danger"
      : "bg-gradient-to-r from-jarvis-primary/70 to-jarvis-primary";

  return (
    <div className="h-1.5 w-full bg-jarvis-surface rounded-full overflow-hidden border border-jarvis-border/10">
      <div
        className={cn("h-full rounded-full transition-all duration-700 shadow-glow-sm", colorClass)}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

function CompactStat({
  label,
  value,
  sub,
  icon: Icon,
  bar,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ElementType;
  bar?: number;
}) {
  return (
    <div className="p-3 rounded-lg bg-jarvis-surface/40 border border-jarvis-border/10 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-jarvis-muted">
          <Icon className="w-3.5 h-3.5" />
          <span className="text-[10px] uppercase tracking-wider">{label}</span>
        </div>
        {sub && <span className="text-[10px] text-jarvis-muted/70">{sub}</span>}
      </div>
      <div className="text-sm font-medium text-jarvis-foreground truncate">{value}</div>
      {bar !== undefined && <MetricBar value={bar} />}
    </div>
  );
}

export function SystemMonitor({ metrics, formatBytes, formatSize }: SystemMonitorProps) {
  const cpuTempColor =
    metrics.cpuTemp == null
      ? "text-jarvis-muted"
      : metrics.cpuTemp > 75
      ? "text-jarvis-danger"
      : metrics.cpuTemp > 60
      ? "text-jarvis-warning"
      : "text-jarvis-success";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-jarvis-orange">
          <Activity className="w-4 h-4" />
          <span className="text-xs font-medium uppercase tracking-widest">System Status</span>
        </div>
        <span className="text-[10px] text-jarvis-muted">
          {metrics.cpuTemp != null ? `${metrics.cpuTemp.toFixed(1)}°C` : "--"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <CompactStat
          label="CPU"
          value={`${metrics.cpuUsage.toFixed(1)}%`}
          sub={metrics.cpuName.split(" ").slice(0, 3).join(" ")}
          icon={Cpu}
          bar={metrics.cpuUsage}
        />
        <CompactStat
          label="GPU"
          value={`${metrics.gpuUsage.toFixed(1)}%`}
          sub={metrics.gpuName.split(" ").slice(0, 3).join(" ")}
          icon={Activity}
          bar={metrics.gpuUsage}
        />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-1 p-3 rounded-lg bg-jarvis-surface/40 border border-jarvis-border/10 flex flex-col items-center justify-center gap-1">
          <Thermometer className={cn("w-4 h-4", cpuTempColor)} />
          <span className={cn("text-lg font-semibold leading-none", cpuTempColor)}>
            {metrics.cpuTemp != null ? `${metrics.cpuTemp.toFixed(0)}°` : "--"}
          </span>
          <span className="text-[10px] text-jarvis-muted">CPU Temp</span>
        </div>
        <div className="col-span-2 p-3 rounded-lg bg-jarvis-surface/40 border border-jarvis-border/10 flex flex-col gap-2">
          <div className="flex items-center justify-between text-[10px] text-jarvis-muted">
            <span className="flex items-center gap-1">
              <ArrowDown className="w-3 h-3 text-jarvis-success" /> 下行
            </span>
            <span>{formatBytes(metrics.networkRecvSpeed)}</span>
          </div>
          <div className="flex items-center justify-between text-[10px] text-jarvis-muted">
            <span className="flex items-center gap-1">
              <ArrowUp className="w-3 h-3 text-jarvis-primary" /> 上行
            </span>
            <span>{formatBytes(metrics.networkSentSpeed)}</span>
          </div>
        </div>
      </div>

      <div className="p-3 rounded-lg bg-jarvis-surface/40 border border-jarvis-border/10 space-y-2">
        <div className="flex items-center justify-between text-[10px] text-jarvis-muted">
          <span className="flex items-center gap-1">
            <HardDrive className="w-3.5 h-3.5" /> C: 磁盘
          </span>
          <span>
            {formatSize(metrics.diskUsed)} / {formatSize(metrics.diskTotal)}
          </span>
        </div>
        <MetricBar value={metrics.diskUsage} color={metrics.diskUsage > 85 ? "danger" : "primary"} />
        <div className="flex justify-between text-[10px] text-jarvis-muted">
          <span>已用 {metrics.diskUsage}%</span>
          <span>{formatSize(metrics.diskTotal - metrics.diskUsed)} 可用</span>
        </div>
      </div>
    </div>
  );
}
