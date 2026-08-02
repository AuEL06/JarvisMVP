import { useEffect, useMemo, useState } from "react";
import type { SystemMetrics } from "@/hooks/useSystemMetrics";
import type { NewsResponse, WeatherResponse } from "@/lib/api";
import { electronInvoke } from "@/lib/electron";

interface SystemStatusPanelProps {
  metrics: SystemMetrics;
  weather: WeatherResponse | null;
  news: NewsResponse | null;
  weatherError: string | null;
  newsError: string | null;
  formatBytes: (value: number | null) => string;
  formatSize: (value: number | null) => string;
}

function SectionTitle({ code, title }: { code: string; title: string }) {
  return <div className="section-heading system-heading"><span>{code}</span><i>//</i><b>{title}</b></div>;
}

function MeterRow({ label, value, percent, amber = false }: {
  label: string;
  value: string;
  percent: number | null;
  amber?: boolean;
}) {
  const width = percent != null && Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  return (
    <div className={`meter-row ${amber ? "amber" : ""}`}>
      <div><span>{label}</span><b title={value}>{value}</b></div>
      <div className="meter-track" aria-hidden="true"><i style={{ width: `${width}%` }} /></div>
    </div>
  );
}

function linePoints(values: number[], width: number, height: number, max: number) {
  return values.map((value, index) => {
    const x = values.length === 1 ? width : (index / (values.length - 1)) * width;
    const y = height - (value / max) * (height - 8) - 4;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

function NetworkChart({ download, upload }: { download: number[]; upload: number[] }) {
  if (download.length < 2 && upload.length < 2) return <div className="network-chart-empty">等待速率样本</div>;
  const width = 330;
  const height = 64;
  const max = Math.max(1, ...download, ...upload);
  const downPoints = linePoints(download, width, height, max);
  const upPoints = linePoints(upload, width, height, max);
  return (
    <svg className="network-chart" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-label="真实网络流量趋势">
      <polyline points={downPoints} fill="none" stroke="#2cc9ff" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <polyline points={upPoints} fill="none" stroke="#d28a2c" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function metric(value: number | null, suffix = "%") {
  return value == null || !Number.isFinite(value) ? "不可用" : `${value.toFixed(1)}${suffix}`;
}

function weatherText(code: number) {
  if (code === 0) return "晴";
  if (code <= 3) return "多云";
  if (code === 45 || code === 48) return "雾";
  if (code <= 67) return "雨";
  if (code <= 77) return "雪";
  if (code <= 82) return "阵雨";
  if (code <= 99) return "雷暴";
  return `天气代码 ${code}`;
}

function shortDate(value: string | null) {
  if (!value) return "时间未知";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : date.toLocaleString("zh-CN", { hour12: false });
}

export function SystemStatusPanel({
  metrics,
  weather,
  news,
  weatherError,
  newsError,
  formatBytes,
  formatSize,
}: SystemStatusPanelProps) {
  const [downloadHistory, setDownloadHistory] = useState<number[]>([]);
  const [uploadHistory, setUploadHistory] = useState<number[]>([]);

  useEffect(() => {
    if (Number.isFinite(metrics.networkRecvSpeed)) {
      setDownloadHistory((values) => [...values.slice(-29), metrics.networkRecvSpeed]);
    }
    if (Number.isFinite(metrics.networkSentSpeed)) {
      setUploadHistory((values) => [...values.slice(-29), metrics.networkSentSpeed]);
    }
  }, [metrics.networkRecvSpeed, metrics.networkSentSpeed]);

  const memoryValue = useMemo(() => {
    if (metrics.memory?.used_bytes != null && metrics.memory.total_bytes != null) {
      return `${formatSize(metrics.memory.used_bytes)} / ${formatSize(metrics.memory.total_bytes)}`;
    }
    return "不可用";
  }, [formatSize, metrics.memory]);

  return (
    <div className="systems-panel">
      <section className="system-section hardware-section">
        <SectionTitle code="SYSTEM" title="硬件监控" />
        <div className="hardware-meters">
          <MeterRow label="CPU" value={`${metrics.cpu?.name ?? "不可用"} · ${metric(metrics.cpu?.usage_pct ?? null)}`} percent={metrics.cpu?.usage_pct ?? null} />
          <MeterRow label="GPU" value={`${metrics.gpu?.name ?? "不可用"} · ${metric(metrics.gpu?.usage_pct ?? null)}`} percent={metrics.gpu?.usage_pct ?? null} />
          <MeterRow label="MEM" value={memoryValue} percent={metrics.memory?.usage_pct ?? null} />
          <MeterRow label="TEMP" value={metric(metrics.cpu?.temp_c ?? null, "°C")} percent={metrics.cpu?.temp_c ?? null} amber />
        </div>
        <div className="panel-source-line">
          <span>{metrics.source}</span><time>{shortDate(metrics.captured_at)}</time>
          {(metrics.stale || metrics.error) && <b>{metrics.stale ? "缓存" : "异常"} · {metrics.error}</b>}
        </div>
      </section>

      <section className="system-section network-section">
        <SectionTitle code="NETWORK" title="网络流量" />
        <div className="network-readout"><span>DOWN</span><b>{formatBytes(metrics.network?.receive_bps ?? null)}</b></div>
        <div className="network-readout"><span>UP</span><b>{formatBytes(metrics.network?.send_bps ?? null)}</b></div>
        <NetworkChart download={downloadHistory} upload={uploadHistory} />
      </section>

      <section className="system-section weather-section">
        <SectionTitle code="WEATHER" title={weather?.location.city ?? "自动定位"} />
        {weather ? (
          <div className="weather-readout">
            <div className="sun-disc" aria-hidden="true"><i /></div>
            <strong>{weather.current.temperature_c.toFixed(0)}°</strong>
            <div>
              <span>{weatherText(weather.current.weather_code)} · 体感 <b>{weather.current.apparent_c.toFixed(0)}°</b></span>
              <span>湿度 {weather.current.humidity_pct}% · 风速 {weather.current.wind_kph} km/h</span>
              <span>{weather.source} · {weather.stale ? "缓存" : shortDate(weather.updated_at)}</span>
            </div>
          </div>
        ) : <p className="panel-empty-state">{weatherError || "正在获取天气"}</p>}
        {weather?.error && <p className="panel-error-state">{weather.error}</p>}
      </section>

      <section className="system-section feed-section">
        <SectionTitle code="FEED" title="国内新闻" />
        <div className="feed-list">
          {news?.items.map((item) => (
            <button key={item.id} type="button" onClick={() => electronInvoke("open-news", { url: item.url })}>
              <p>{item.title}</p>
              <span>{item.source} · <b>{shortDate(item.published_at)}</b></span>
            </button>
          ))}
          {!news && <p className="panel-empty-state">{newsError || "正在获取新闻"}</p>}
        </div>
        {news && <div className="panel-source-line"><span>RSS 聚合</span><time>{shortDate(news.updated_at)}</time>{news.error && <b>{news.error}</b>}</div>}
      </section>
    </div>
  );
}
