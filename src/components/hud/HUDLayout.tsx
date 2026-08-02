import { useEffect, useState } from "react";
import { useSystemMetrics } from "@/hooks/useSystemMetrics";
import { getNews, getWeather, type NewsResponse, type WeatherResponse } from "@/lib/api";
import { useJarvisChat } from "./hooks/useJarvisChat";
import { HUDBackground } from "./HUDBackground";
import { HUDStatusBar, type HUDTab } from "./HUDStatusBar";
import { ChatPanel } from "./ChatPanel";
import { EnergyCore } from "./EnergyCore";
import { SystemStatusPanel } from "./SystemStatusPanel";
import { HUDFooter } from "./HUDFooter";
import { SystemsView } from "./SystemsView";
import { CommsView } from "./CommsView";
import { LogsView } from "./LogsView";

export function HUDLayout() {
  const { metrics, formatBytes, formatSize } = useSystemMetrics(2000);
  const chat = useJarvisChat();
  const [activeTab, setActiveTab] = useState<HUDTab>("neural");
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [news, setNews] = useState<NewsResponse | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [newsError, setNewsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getWeather()
      .then((value) => { if (!cancelled) setWeather(value); })
      .catch((error) => { if (!cancelled) setWeatherError(error instanceof Error ? error.message : String(error)); });
    void getNews("domestic", 6)
      .then((value) => { if (!cancelled) setNews(value); })
      .catch((error) => { if (!cancelled) setNewsError(error instanceof Error ? error.message : String(error)); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="jarvis-console">
      <HUDBackground />

      <HUDStatusBar
        status={chat.status}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />

      <section className={`hud-view ${activeTab === "neural" ? "is-active" : ""}`} aria-hidden={activeTab !== "neural"}>
        <main className="console-grid">
        <section className="console-panel console-panel-left" aria-label="对话频道">
          <span className="panel-corner tl" />
          <span className="panel-corner tr" />
          <span className="panel-corner bl" />
          <span className="panel-corner br" />
          <ChatPanel
            messages={chat.messages}
            input={chat.input}
            setInput={chat.setInput}
            isLoading={chat.isLoading}
            onSend={chat.handleSend}
            onKeyDown={chat.handleKeyDown}
          />
        </section>

        <section className="core-stage" aria-label="神经核心">
          <span className="stage-corner tl" />
          <span className="stage-corner tr" />
          <span className="stage-corner bl" />
          <span className="stage-corner br" />
          <EnergyCore
            status={chat.status}
            isSpeaking={chat.isLoading || chat.status === "ANALYZING..."}
            onClick={chat.handleCoreClick}
          />
        </section>

        <section className="console-panel console-panel-right" aria-label="系统监控">
          <span className="panel-corner tl" />
          <span className="panel-corner tr" />
          <span className="panel-corner bl" />
          <span className="panel-corner br" />
          <SystemStatusPanel
            metrics={metrics}
            weather={weather}
            news={news}
            weatherError={weatherError}
            newsError={newsError}
            formatBytes={formatBytes}
            formatSize={formatSize}
          />
        </section>
        </main>
      </section>

      <section className={`hud-view ${activeTab === "systems" ? "is-active" : ""}`} aria-hidden={activeTab !== "systems"}>
        <SystemsView metrics={metrics} formatBytes={formatBytes} formatSize={formatSize} />
      </section>

      <section className={`hud-view ${activeTab === "comms" ? "is-active" : ""}`} aria-hidden={activeTab !== "comms"}>
        <CommsView chat={chat} />
      </section>

      <section className={`hud-view ${activeTab === "logs" ? "is-active" : ""}`} aria-hidden={activeTab !== "logs"}>
        <LogsView />
      </section>

      <HUDFooter metrics={metrics} weather={weather} />
    </div>
  );
}
