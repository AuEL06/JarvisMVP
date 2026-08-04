import { useMemo } from "react";
import { History, MessageSquare } from "lucide-react";
import { cn } from "../../lib/utils";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

interface HistoryPanelProps {
  messages: Message[];
  activeId?: string | null;
  onSelect?: (id: string) => void;
}

export function HistoryPanel({ messages, activeId, onSelect }: HistoryPanelProps) {
  const sessions = useMemo(() => {
    const groups = new Map<string, Message[]>();
    for (const msg of messages) {
      const dateKey = msg.timestamp.toLocaleDateString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      if (!groups.has(dateKey)) groups.set(dateKey, []);
      groups.get(dateKey)!.push(msg);
    }

    return Array.from(groups.entries())
      .map(([date, msgs]) => {
        const firstUser = msgs.find((m) => m.role === "user");
        const title = firstUser
          ? firstUser.content.trim().slice(0, 28) || "新会话"
          : "新会话";
        return {
          id: `${date}-${msgs[0].id}`,
          date,
          title: title.length >= 28 ? `${title}...` : title,
          count: msgs.length,
          time: msgs[0].timestamp,
        };
      })
      .sort((a, b) => b.time.getTime() - a.time.getTime());
  }, [messages]);

  return (
    <div className="flex flex-col gap-3 min-h-0">
      <div className="flex items-center gap-2 text-jarvis-orange">
        <History className="w-4 h-4" />
        <span className="text-xs font-medium uppercase tracking-widest">Session Log</span>
      </div>

      {sessions.length === 0 ? (
        <div className="text-center py-6 text-xs text-jarvis-muted border border-dashed border-jarvis-border/20 rounded-lg">
          暂无历史会话
        </div>
      ) : (
        <div className="flex flex-col gap-2 overflow-y-auto custom-scrollbar pr-1 max-h-[260px]">
          {sessions.map((session) => (
            <button
              key={session.id}
              onClick={() => onSelect?.(session.id)}
              className={cn(
                "text-left p-2.5 rounded-lg border transition-all duration-200 group",
                activeId === session.id
                  ? "bg-jarvis-primary/10 border-jarvis-primary/40"
                  : "bg-jarvis-surface/40 border-jarvis-border/10 hover:border-jarvis-primary/30 hover:bg-jarvis-surface/60"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MessageSquare className="w-3 h-3 text-jarvis-primary flex-shrink-0 mt-0.5" />
                  <span className="text-xs text-jarvis-foreground truncate">{session.title}</span>
                </div>
                <span className="text-[10px] text-jarvis-muted flex-shrink-0">
                  {session.time.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
              <div className="flex items-center justify-between mt-1.5">
                <span className="text-[10px] text-jarvis-muted">{session.date}</span>
                <span className="text-[10px] text-jarvis-primary">{session.count} 条</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
