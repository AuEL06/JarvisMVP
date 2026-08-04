import { useEffect, useMemo, useState } from "react";
import { Minus, Settings, X } from "lucide-react";
import { electronInvoke } from "@/lib/electron";
import type { JarvisStatus } from "./hooks/useJarvisChat";

export type HUDTab = "neural" | "systems" | "comms" | "logs";

const tabs: Array<{ key: HUDTab; label: string }> = [
  { key: "neural", label: "NEURAL" },
  { key: "systems", label: "SYSTEMS" },
  { key: "comms", label: "COMMS" },
  { key: "logs", label: "LOGS" },
];

interface HUDStatusBarProps {
  status: JarvisStatus;
  activeTab: HUDTab;
  onTabChange: (tab: HUDTab) => void;
}

export function HUDStatusBar({ status, activeTab, onTabChange }: HUDStatusBarProps) {
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const clock = useMemo(
    () => now.toLocaleTimeString("zh-CN", { hour12: false }),
    [now]
  );

  return (
    <header className="console-header drag-region">
      <div className="brand-lockup">
        <span className="brand-orb" aria-hidden="true" />
        <strong>J · A · R · V · I · S</strong>
        <span>NEURAL OS v4.2</span>
      </div>

      <nav className="primary-nav no-drag" aria-label="主视图">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`no-drag ${activeTab === tab.key ? "active" : ""}`}
            aria-pressed={activeTab === tab.key}
            onClick={() => onTabChange(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="header-status no-drag">
        <span className={`online-state ${status === "ONLINE" ? "nominal" : "busy"}`}>
          <i aria-hidden="true" />
          {status === "ONLINE" ? "ONLINE" : status.replace("...", "")}
        </span>
        <time>{clock}</time>
        <button type="button" className="icon-command no-drag" aria-label="设置" title="设置" onClick={() => electronInvoke("open-settings")}>
          <Settings size={15} />
        </button>
        <button type="button" className="icon-command no-drag" aria-label="最小化" title="最小化" onClick={() => electronInvoke("minimize-window")}>
          <Minus size={16} />
        </button>
        <button type="button" className="icon-command danger no-drag" aria-label="关闭" title="关闭" onClick={() => electronInvoke("close-window")}>
          <X size={15} />
        </button>
      </div>
    </header>
  );
}
