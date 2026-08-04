import { useEffect, useState } from "react";
import type { SystemMetrics } from "@/hooks/useSystemMetrics";
import type { WeatherResponse } from "@/lib/api";

interface HUDFooterProps {
  metrics: SystemMetrics;
  weather: WeatherResponse | null;
}

function timeLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "UNKNOWN" : date.toLocaleTimeString("zh-CN", { hour12: false });
}

export function HUDFooter({ metrics, weather }: HUDFooterProps) {
  const [fps, setFps] = useState<number | null>(null);

  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const measure = (now: number) => {
      frames += 1;
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(measure);
    };
    raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <footer className="console-footer">
      <span>
        LOCATION <b>{weather ? `${weather.location.latitude.toFixed(2)}, ${weather.location.longitude.toFixed(2)}` : "UNAVAILABLE"}</b>
      </span>
      <span>CAPTURE <b>{timeLabel(metrics.captured_at)}</b></span>
      <span>FPS <b>{fps ?? "--"}</b></span>
      <span className={`footer-mode ${metrics.stale || metrics.error ? "warning" : ""}`}>
        {metrics.source} · {metrics.stale ? "STALE" : metrics.error ? "PARTIAL" : "LIVE"}
      </span>
    </footer>
  );
}
