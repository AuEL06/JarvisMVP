import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CloudSun,
  Cpu,
  ExternalLink,
  HardDrive,
  Network,
  Newspaper,
  Server,
} from "lucide-react";
import type { SystemMetrics } from "@/hooks/useSystemMetrics";
import {
  getHealth,
  getNews,
  getWeather,
  type HealthStatus,
  type NewsResponse,
  type WeatherResponse,
} from "@/lib/api";
import { electronInvoke } from "@/lib/electron";

interface SystemsViewProps {
  metrics: SystemMetrics;
  formatBytes: (value: number | null) => string;
  formatSize: (value: number | null) => string;
}

function dateLabel(value: string | null) {
  if (!value) return "时间未知";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : date.toLocaleString("zh-CN", { hour12: false });
}

function valueLabel(value: number | null, suffix = "%") {
  return value == null || !Number.isFinite(value) ? "不可用" : `${value.toFixed(1)}${suffix}`;
}

function DataState({ stale, error }: { stale?: boolean; error?: string | null }) {
  if (!stale && !error) return null;
  return (
    <span className={`systems-data-state ${stale ? "stale" : "error"}`}>
      <AlertTriangle size={12} /> {stale ? "缓存数据" : "部分不可用"} {error && `· ${error}`}
    </span>
  );
}

export function SystemsView({ metrics, formatBytes, formatSize }: SystemsViewProps) {
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [domestic, setDomestic] = useState<NewsResponse | null>(null);
  const [world, setWorld] = useState<NewsResponse | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    const load = async <T,>(key: string, request: () => Promise<T>, apply: (value: T) => void) => {
      try {
        const value = await request();
        if (!cancelled) apply(value);
      } catch (error) {
        if (!cancelled) {
          setErrors((current) => ({
            ...current,
            [key]: error instanceof Error ? error.message : String(error),
          }));
        }
      }
    };
    void load("weather", getWeather, setWeather);
    void load("domestic", () => getNews("domestic", 8), setDomestic);
    void load("world", () => getNews("world", 8), setWorld);
    void load("backend", getHealth, setHealth);
    return () => { cancelled = true; };
  }, []);

  const disk = metrics.disks[0] ?? null;
  const newsGroups = [
    { label: "国内", response: domestic, error: errors.domestic },
    { label: "国际", response: world, error: errors.world },
  ];

  return (
    <main className="systems-view" aria-label="系统详情">
      <header className="systems-view-header">
        <div>
          <span>SYSTEMS / READ ONLY</span>
          <h1>运行状态与实时数据</h1>
        </div>
        <div className="systems-capture">
          <b>{metrics.source}</b>
          <time>{dateLabel(metrics.captured_at)}</time>
          <DataState stale={metrics.stale} error={metrics.error} />
        </div>
      </header>

      {metrics.unsupported.length > 0 && (
        <div className="systems-unsupported">
          <AlertTriangle size={14} /> 不支持或不可用：{metrics.unsupported.join("、")}
        </div>
      )}

      <div className="systems-metric-grid">
        <section className="systems-module">
          <h2><Cpu size={15} /> 处理器</h2>
          <strong>{valueLabel(metrics.cpu?.usage_pct ?? null)}</strong>
          <p>{metrics.cpu?.name ?? "CPU 不可用"}</p>
          <span>温度 {valueLabel(metrics.cpu?.temp_c ?? null, "°C")}</span>
        </section>
        <section className="systems-module">
          <h2><Activity size={15} /> 图形处理器</h2>
          <strong>{valueLabel(metrics.gpu?.usage_pct ?? null)}</strong>
          <p>{metrics.gpu?.name ?? "GPU 不可用"}</p>
          <span>{metrics.gpu?.provider ?? "采集器不可用"}</span>
        </section>
        <section className="systems-module">
          <h2><Server size={15} /> 内存</h2>
          <strong>{valueLabel(metrics.memory?.usage_pct ?? null)}</strong>
          <p>{formatSize(metrics.memory?.used_bytes ?? null)} / {formatSize(metrics.memory?.total_bytes ?? null)}</p>
          <span>物理内存实时占用</span>
        </section>
        <section className="systems-module">
          <h2><HardDrive size={15} /> 磁盘</h2>
          <strong>{disk?.device ?? "不可用"}</strong>
          <p>{formatSize(disk?.used_bytes ?? null)} / {formatSize(disk?.total_bytes ?? null)}</p>
          <span>{metrics.disks.length} 个本地卷</span>
        </section>
        <section className="systems-module">
          <h2><Network size={15} /> 网络</h2>
          <strong>↓ {formatBytes(metrics.network?.receive_bps ?? null)}</strong>
          <p>↑ {formatBytes(metrics.network?.send_bps ?? null)}</p>
          <span>累计接收 {formatSize(metrics.network?.received_bytes ?? null)}</span>
        </section>
        <section className="systems-module">
          <h2><Server size={15} /> 后端服务</h2>
          <strong>{health ? (health.db_ok ? "数据库在线" : "数据库异常") : "状态未知"}</strong>
          <p>{health ? `Jarvis Backend ${health.version}` : errors.backend || "正在连接"}</p>
          <span>{health ? (health.ollama_ok ? "Ollama 在线" : "Ollama 离线") : "健康检查未完成"}</span>
        </section>
      </div>

      <div className="systems-detail-grid">
        <section className="systems-table-module">
          <header><h2>进程快照</h2><span>{metrics.processes.length} 项 · 只读</span></header>
          <div className="systems-table-scroll">
            <table>
              <thead><tr><th>PID</th><th>名称</th><th>CPU</th><th>内存</th></tr></thead>
              <tbody>
                {metrics.processes.map((process) => (
                  <tr key={`${process.pid}-${process.name}`}>
                    <td>{process.pid}</td><td>{process.name}</td>
                    <td>{valueLabel(process.cpu_pct)}</td><td>{formatSize(process.memory_bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {metrics.processes.length === 0 && <p className="systems-empty">进程信息不可用</p>}
          </div>
        </section>

        <section className="systems-table-module">
          <header><h2>Windows 服务</h2><span>{metrics.services.length} 项 · 只读</span></header>
          <div className="systems-table-scroll">
            <table>
              <thead><tr><th>服务</th><th>状态</th><th>启动类型</th></tr></thead>
              <tbody>
                {metrics.services.map((service) => (
                  <tr key={service.name}>
                    <td title={service.display_name}>{service.name}</td><td>{service.status}</td>
                    <td>{service.start_type ?? "未知"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {metrics.services.length === 0 && <p className="systems-empty">服务信息不可用</p>}
          </div>
        </section>
      </div>

      <div className="systems-live-grid">
        <section className="systems-live-module">
          <header><h2><CloudSun size={15} /> 自动定位天气</h2><DataState stale={weather?.stale} error={weather?.error || errors.weather} /></header>
          {weather ? (
            <div className="systems-weather-detail">
              <strong>{weather.current.temperature_c.toFixed(1)}°C</strong>
              <p>{weather.location.city} · 体感 {weather.current.apparent_c.toFixed(1)}°C</p>
              <span>湿度 {weather.current.humidity_pct}% · 风速 {weather.current.wind_kph} km/h</span>
              <small>{weather.source} · {dateLabel(weather.updated_at)}</small>
            </div>
          ) : <p className="systems-empty">{errors.weather || "正在获取天气"}</p>}
        </section>

        {newsGroups.map((group) => (
          <section className="systems-live-module" key={group.label}>
            <header><h2><Newspaper size={15} /> {group.label}新闻</h2><DataState stale={group.response?.stale} error={group.response?.error || group.error} /></header>
            <div className="systems-news-list">
              {group.response?.items.map((item) => (
                <button key={item.id} type="button" onClick={() => electronInvoke("open-news", { url: item.url })}>
                  <span>{item.title}</span><ExternalLink size={13} aria-hidden="true" />
                  <small>{item.source} · {dateLabel(item.published_at)}</small>
                </button>
              ))}
              {!group.response && <p className="systems-empty">{group.error || "正在获取新闻"}</p>}
            </div>
            {group.response && <footer>{dateLabel(group.response.updated_at)}</footer>}
          </section>
        ))}
      </div>
    </main>
  );
}
