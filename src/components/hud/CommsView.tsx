import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock3, Radio } from "lucide-react";
import {
  getHealth,
  getLogs,
  getProviderStatuses,
  getSettings,
  type HealthStatus,
  type JarvisSettings,
  type LogEntry,
  type ProviderStatus,
} from "@/lib/api";
import { ChatPanel } from "./ChatPanel";
import type { UseJarvisChatReturn } from "./hooks/useJarvisChat";

interface CommsViewProps {
  chat: UseJarvisChatReturn;
}

interface CommsData {
  settings: JarvisSettings | null;
  health: HealthStatus | null;
  providers: ProviderStatus[];
  events: LogEntry[];
}

const EMPTY_DATA: CommsData = { settings: null, health: null, providers: [], events: [] };

function timeLabel(value: string | null) {
  if (!value) return "时间未知";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : date.toLocaleString("zh-CN", { hour12: false });
}

function eventProvider(event: LogEntry | undefined) {
  const provider = event?.details?.provider;
  return typeof provider === "string" ? provider : null;
}

export function CommsView({ chat }: CommsViewProps) {
  const [data, setData] = useState<CommsData>(EMPTY_DATA);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const results = await Promise.allSettled([
        getSettings(), getHealth(), getProviderStatuses(), getLogs({ category: "provider", limit: 30 }),
      ]);
      if (cancelled) return;
      const failed = results.find((result) => result.status === "rejected");
      setError(failed?.status === "rejected" ? String(failed.reason) : null);
      setData((current) => ({
        settings: results[0].status === "fulfilled" ? results[0].value : current.settings,
        health: results[1].status === "fulfilled" ? results[1].value : current.health,
        providers: results[2].status === "fulfilled" ? results[2].value : current.providers,
        events: results[3].status === "fulfilled" ? results[3].value.items : current.events,
      }));
    };
    void load();
    const timer = window.setInterval(load, 15_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);

  const latestChatEvent = data.events.find(
    (event) => event.source === "provider.selected" || event.source === "provider.failed",
  );
  const selectedEvent = latestChatEvent?.source === "provider.selected" ? latestChatEvent : undefined;
  const provider = eventProvider(latestChatEvent) || data.settings?.chat_provider || "未知";
  const providerStatus = data.providers.find((item) => item.name.toLowerCase() === provider.toLowerCase());
  const providerHealthEvent = data.events.find(
    (event) => event.source === "provider.health" && event.entity_ref?.toLowerCase() === provider.toLowerCase(),
  );
  const isLocal = ["local", "ollama"].includes(provider.toLowerCase());
  const healthy = (latestChatEvent ? latestChatEvent.source === "provider.selected" : null)
    ?? providerStatus?.healthy
    ?? (providerHealthEvent ? providerHealthEvent.severity === "info" : null)
    ?? (isLocal ? data.health?.ollama_ok : null);
  const loggedLatency = latestChatEvent?.details?.latency_ms ?? providerHealthEvent?.details?.latency_ms;
  const latency = providerStatus?.latency_ms
    ?? (typeof loggedLatency === "number" ? loggedLatency : null);
  const loggedModel = selectedEvent?.details?.model;
  const model = typeof loggedModel === "string"
    ? loggedModel
    : isLocal ? data.settings?.text_model : data.settings?.external_api_model;
  const providerErrors = useMemo(
    () => data.events.filter((event) => event.source === "provider.failed"),
    [data.events],
  );

  return (
    <main className="comms-view" aria-label="通信中心">
      <section className="comms-chat-shell">
        <ChatPanel
          messages={chat.messages}
          input={chat.input}
          setInput={chat.setInput}
          isLoading={chat.isLoading}
          onSend={chat.handleSend}
          onKeyDown={chat.handleKeyDown}
        />
      </section>

      <aside className="comms-telemetry" aria-label="提供方状态">
        <header>
          <span>COMMS / LINK CONTROL</span>
          <h1>模型链路</h1>
        </header>

        {error && <div className="comms-alert"><AlertTriangle size={14} /> {error}</div>}

        <dl className="comms-link-grid">
          <div><dt><Radio size={13} /> 活动提供方</dt><dd>{provider}</dd></div>
          <div><dt><Activity size={13} /> 当前模型</dt><dd>{model || "未配置"}</dd></div>
          <div>
            <dt>{healthy === false ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />} 连接状态</dt>
            <dd className={healthy === false ? "fault" : healthy === true ? "nominal" : "unknown"}>
              {healthy === true ? "在线" : healthy === false ? "不可用" : "状态未知"}
            </dd>
          </div>
          <div><dt><Clock3 size={13} /> 响应延迟</dt><dd>{latency == null ? "不可用" : `${latency.toFixed(0)} ms`}</dd></div>
        </dl>

        <section className="comms-provider-list">
          <h2>提供方健康</h2>
          {data.providers.map((item) => (
            <article key={item.name}>
              <span className={item.healthy ? "nominal" : "fault"}>{item.name}</span>
              <b>{item.latency_ms == null ? "--" : `${item.latency_ms.toFixed(0)} ms`}</b>
              <small>{item.error || timeLabel(item.last_success_at)}</small>
            </article>
          ))}
          {data.providers.length === 0 && <p>尚无提供方健康记录</p>}
        </section>

        <section className="comms-fallbacks">
          <h2><AlertTriangle size={14} /> 请求错误</h2>
          {providerErrors.map((event) => (
            <article key={event.id}>
              <strong>{event.summary}</strong>
              <time>{timeLabel(event.timestamp)}</time>
              {typeof event.details?.error === "string" && <p>{event.details.error}</p>}
            </article>
          ))}
          {providerErrors.length === 0 && <p>暂无请求错误；系统不会静默回退</p>}
        </section>
      </aside>
    </main>
  );
}
