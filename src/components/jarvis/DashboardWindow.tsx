import { useEffect, useState } from "react";
import { AlertTriangle, Cloud, CloudRain, ExternalLink, Newspaper, Sun, Wind } from "lucide-react";
import { JarvisFrame } from "./JarvisFrame";
import { getNews, getWeather, type NewsResponse, type WeatherResponse } from "../../lib/api";
import { electronInvoke } from "../../lib/electron";

interface DashboardWindowProps {
  onClose?: () => void;
  onMinimize?: () => void;
}

function dateLabel(value: string | null) {
  if (!value) return "时间未知";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : date.toLocaleString("zh-CN", { hour12: false });
}

function WeatherIcon({ code }: { code: number }) {
  if (code === 0) return <Sun className="w-10 h-10 text-jarvis-orange" />;
  if (code >= 51) return <CloudRain className="w-10 h-10 text-jarvis-primary" />;
  return <Cloud className="w-10 h-10 text-jarvis-primary" />;
}

export function DashboardWindow({ onClose, onMinimize }: DashboardWindowProps) {
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [news, setNews] = useState<NewsResponse | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [newsError, setNewsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getWeather()
      .then((value) => { if (!cancelled) setWeather(value); })
      .catch((error) => { if (!cancelled) setWeatherError(error instanceof Error ? error.message : String(error)); });
    void getNews("domestic", 12)
      .then((value) => { if (!cancelled) setNews(value); })
      .catch((error) => { if (!cancelled) setNewsError(error instanceof Error ? error.message : String(error)); });
    return () => { cancelled = true; };
  }, []);

  return (
    <JarvisFrame
      title="Dashboard"
      status={weather || news ? "online" : "processing"}
      onClose={onClose}
      onMinimize={onMinimize}
      className="w-[560px] h-[680px]"
      contentClassName="flex flex-col p-4 overflow-y-auto custom-scrollbar"
    >
      <section className="glass-panel p-4 mb-4">
        <header className="flex items-center justify-between gap-3 mb-3">
          <h3 className="text-sm font-medium text-jarvis-foreground flex items-center gap-2">
            <Sun className="w-4 h-4 text-jarvis-orange" /> 自动定位天气
          </h3>
          {weather && <span className="text-[10px] text-jarvis-muted">{weather.source}</span>}
        </header>
        {weather ? (
          <>
            <div className="flex items-center gap-4">
              <WeatherIcon code={weather.current.weather_code} />
              <div>
                <div className="text-3xl font-light text-jarvis-foreground">{weather.current.temperature_c.toFixed(1)}°C</div>
                <div className="text-sm text-jarvis-muted">{weather.location.city} · {weather.location.region}</div>
              </div>
              <div className="flex-1 grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center gap-1 text-jarvis-muted"><Wind className="w-3 h-3" /> {weather.current.wind_kph} km/h</div>
                <div className="text-jarvis-muted">湿度 {weather.current.humidity_pct}%</div>
                <div className="text-jarvis-muted">体感 {weather.current.apparent_c.toFixed(1)}°C</div>
                <div className="text-jarvis-muted">代码 {weather.current.weather_code}</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 text-[10px] text-jarvis-muted">
              <span>{dateLabel(weather.updated_at)}</span>
              {(weather.stale || weather.error) && <span className="text-jarvis-warning">缓存 · {weather.error}</span>}
            </div>
          </>
        ) : (
          <p className="text-xs text-jarvis-muted flex items-center gap-2">
            {weatherError && <AlertTriangle className="w-3 h-3 text-jarvis-danger" />}
            {weatherError || "正在获取天气"}
          </p>
        )}
      </section>

      <section className="flex-1">
        <header className="flex items-center justify-between gap-3 mb-3">
          <h3 className="text-sm font-medium text-jarvis-foreground flex items-center gap-2">
            <Newspaper className="w-4 h-4 text-jarvis-primary" /> 国内新闻
          </h3>
          {news && <span className="text-[10px] text-jarvis-muted">RSS · {dateLabel(news.updated_at)}</span>}
        </header>
        <div className="space-y-2">
          {news?.items.map((item) => (
            <button
              key={item.id}
              type="button"
              className="glass-panel w-full p-3 flex gap-3 text-left hover:border-jarvis-primary/40"
              onClick={() => electronInvoke("open-news", { url: item.url })}
            >
              <Newspaper className="w-5 h-5 mt-0.5 text-jarvis-primary flex-shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="flex items-start gap-2">
                  <strong className="text-sm font-medium text-jarvis-foreground flex-1">{item.title}</strong>
                  <ExternalLink className="w-3 h-3 text-jarvis-muted flex-shrink-0" />
                </span>
                {item.summary_zh && <span className="text-xs text-jarvis-muted line-clamp-2 leading-relaxed mt-1 block">{item.summary_zh}</span>}
                <small className="text-[10px] text-jarvis-muted mt-1 block">{item.source} · {dateLabel(item.published_at)}</small>
              </span>
            </button>
          ))}
          {!news && <p className="text-xs text-jarvis-muted">{newsError || "正在获取新闻"}</p>}
        </div>
        {news?.error && <p className="mt-3 text-xs text-jarvis-warning">{news.stale ? "缓存数据" : "部分来源失败"} · {news.error}</p>}
      </section>
    </JarvisFrame>
  );
}
