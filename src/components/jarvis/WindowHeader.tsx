import type { ReactNode } from "react";
import { X, Minus } from "lucide-react";
import { StatusIndicator } from "./StatusIndicator";
import { cn } from "../../lib/utils";

interface WindowHeaderProps {
  title: string;
  status?: "online" | "processing" | "paused" | "offline";
  statusText?: string;
  onClose?: () => void;
  onMinimize?: () => void;
  headerExtra?: ReactNode;
  className?: string;
}

export function WindowHeader({
  title,
  status = "online",
  statusText,
  onClose,
  onMinimize,
  headerExtra,
  className,
}: WindowHeaderProps) {
  return (
    <div
      className={cn("drag-region relative flex items-center justify-center px-4 py-3", className)}
      style={{ borderBottom: "1px solid rgba(44,201,255,0.12)" }}
    >
      {/* 左侧：标题（居中） */}
      <div className="flex items-center gap-2">
        {headerExtra && <div className="no-drag flex items-center">{headerExtra}</div>}
        <StatusIndicator status={status} size="sm" />
        <span style={{ fontSize: 14, fontWeight: 500, color: "var(--txt)" }}>{title}</span>
        {statusText && (
          <span
            className="text-xs px-2 py-0.5 rounded-full"
            style={{ color: "var(--txt-dim)", background: "rgba(44,201,255,0.06)", border: "1px solid rgba(44,201,255,0.1)" }}
          >
            {statusText}
          </span>
        )}
      </div>

      {/* 右侧：窗口控制 —— 绝对定位固定到右上角 */}
      <div className="no-drag absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
        {onMinimize && (
          <button
            onClick={onMinimize}
            className="no-drag flex items-center justify-center rounded transition-all"
            style={{
              width: 28,
              height: 28,
              color: "rgba(214,239,255,0.6)",
              border: "1px solid rgba(44,201,255,0.15)",
              background: "rgba(44,201,255,0.05)",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = "#fff";
              e.currentTarget.style.borderColor = "rgba(44,201,255,0.4)";
              e.currentTarget.style.background = "rgba(44,201,255,0.12)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = "rgba(214,239,255,0.6)";
              e.currentTarget.style.borderColor = "rgba(44,201,255,0.15)";
              e.currentTarget.style.background = "rgba(44,201,255,0.05)";
            }}
            title="最小化"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        )}
        {onClose && (
          <button
            onClick={onClose}
            className="no-drag flex items-center justify-center rounded transition-all"
            style={{
              width: 28,
              height: 28,
              color: "rgba(255,107,53,0.8)",
              border: "1px solid rgba(255,107,53,0.25)",
              background: "rgba(255,107,53,0.08)",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = "#ff4444";
              e.currentTarget.style.borderColor = "rgba(255,68,68,0.5)";
              e.currentTarget.style.background = "rgba(255,68,68,0.15)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = "rgba(255,107,53,0.8)";
              e.currentTarget.style.borderColor = "rgba(255,107,53,0.25)";
              e.currentTarget.style.background = "rgba(255,107,53,0.08)";
            }}
            title="关闭"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
