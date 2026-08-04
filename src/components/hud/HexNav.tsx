import {
  MessageSquare,
  Activity,
  Monitor,
  BarChart3,
  Hexagon,
  Share2,
  Shield,
  Folder,
  Settings,
} from "lucide-react";

export type NavKey =
  | "chat"
  | "diagnostics"
  | "system"
  | "analytics"
  | "home"
  | "network"
  | "security"
  | "files"
  | "settings";

const items: { key: NavKey; label: string; icon: React.ElementType }[] = [
  { key: "chat", label: "对话", icon: MessageSquare },
  { key: "diagnostics", label: "诊断", icon: Activity },
  { key: "system", label: "系统", icon: Monitor },
  { key: "analytics", label: "分析", icon: BarChart3 },
  { key: "home", label: "核心", icon: Hexagon },
  { key: "network", label: "网络", icon: Share2 },
  { key: "security", label: "安全", icon: Shield },
  { key: "files", label: "文件", icon: Folder },
  { key: "settings", label: "设置", icon: Settings },
];

interface HexNavProps {
  active: NavKey;
  onChange: (key: NavKey) => void;
}

export function HexNav({ active, onChange }: HexNavProps) {
  return (
    <nav
      className="h-20 shrink-0 flex items-center justify-center gap-2 px-4 hud-panel border-x-0 border-b-0 z-20"
      style={{ animation: "panel-in-up 0.6s ease-out 0.15s both" }}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.key;
        return (
          <button
            key={item.key}
            onClick={() => onChange(item.key)}
            className={`hex-btn group flex flex-col items-center justify-center w-[74px] h-[64px] ${
              isActive ? "active" : ""
            }`}
            title={item.label}
          >
            <Icon
              className={`w-5 h-5 mb-0.5 transition-colors ${
                isActive ? "text-[#0a0e17]" : "text-white group-hover:text-[#00d4ff]"
              }`}
            />
            <span
              className={`text-[8px] uppercase tracking-wider font-medium ${
                isActive ? "text-[#0a0e17]" : "text-[#94a3b8] group-hover:text-[#00d4ff]"
              }`}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
