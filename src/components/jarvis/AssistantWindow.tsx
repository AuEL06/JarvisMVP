import { useState, useRef, useEffect } from "react";
import { Send, Copy, Brain, Sparkles, PanelLeftOpen, PanelLeftClose } from "lucide-react";
import { JarvisFrame } from "./JarvisFrame";
import { JarvisBackground } from "./JarvisBackground";
import { SystemMonitor } from "./SystemMonitor";
import { HistoryPanel } from "./HistoryPanel";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { sendChat, getChatHistory } from "../../lib/api";
import {
  onElectronMessage,
  removeElectronMessageListener,
  electronInvoke,
  isElectron,
} from "../../lib/electron";
import { useSystemMetrics } from "../../hooks/useSystemMetrics";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

interface AssistantWindowProps {
  onClose?: () => void;
}

export function AssistantWindow({ onClose }: AssistantWindowProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showCloseDialog, setShowCloseDialog] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { metrics, formatBytes, formatSize } = useSystemMetrics(2000);

  useEffect(() => {
    getChatHistory(50)
      .then((rows) => {
        const loaded = rows.map((row: any) => ({
          id: String(row.id),
          role: row.role,
          content: row.content,
          timestamp: new Date(row.created_at),
        }));
        setMessages(loaded);
      })
      .catch((err) => console.error("加载聊天记录失败", err));
  }, []);

  useEffect(() => {
    onElectronMessage((data) => {
      if (data.type === "ask-close-action") {
        setShowCloseDialog(true);
      }
    });
    return () => removeElectronMessageListener();
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const toggleSidebar = () => {
    const next = !isSidebarOpen;
    if (isElectron()) {
      electronInvoke("resize-main", { expanded: next });
    }
    setIsSidebarOpen(next);
  };

  const handleCloseChoice = (choice: "quit" | "tray") => {
    setShowCloseDialog(false);
    electronInvoke("close-confirmed", { choice });
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const text = input.trim();
    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: text,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    try {
      const resp = await sendChat(text);
      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: resp.content,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errorMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: `请求失败：${err instanceof Error ? err.message : String(err)}`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const headerExtra = (
    <button
      onClick={toggleSidebar}
      className="p-1.5 rounded-md text-jarvis-muted hover:text-jarvis-foreground hover:bg-jarvis-surface transition-colors"
      title={isSidebarOpen ? "收起侧边栏" : "展开侧边栏"}
    >
      {isSidebarOpen ? (
        <PanelLeftClose className="w-4 h-4" />
      ) : (
        <PanelLeftOpen className="w-4 h-4" />
      )}
    </button>
  );

  return (
    <JarvisFrame
      title="Jarvis"
      status="online"
      statusText="运行中"
      onClose={onClose}
      headerExtra={headerExtra}
      className="h-full w-full transition-all duration-300"
      contentClassName="relative"
    >
      <JarvisBackground />

      {showCloseDialog && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="glass-panel p-6 w-[300px] text-center relative overflow-hidden">
            <div className="scan-line absolute inset-x-0 h-px top-0" />
            <h3 className="text-lg font-medium text-jarvis-foreground mb-2">关闭 Jarvis</h3>
            <p className="text-sm text-jarvis-muted mb-6">
              你希望彻底关闭程序，还是最小化到托盘保留悬浮球？
            </p>
            <div className="flex gap-3 justify-center">
              <Button
                variant="outline"
                onClick={() => handleCloseChoice("tray")}
                className="border-jarvis-border/30 text-jarvis-foreground"
              >
                最小化到托盘
              </Button>
              <Button
                onClick={() => handleCloseChoice("quit")}
                className="bg-jarvis-danger/20 text-jarvis-danger hover:bg-jarvis-danger/30 border border-jarvis-danger/30"
              >
                彻底关闭
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="relative z-10 flex h-full">
        {isSidebarOpen && (
          <aside className="w-[420px] h-full border-r border-jarvis-border/20 p-4 overflow-y-auto custom-scrollbar flex flex-col gap-5 bg-black/20">
            <div className="glass-panel p-4 relative overflow-hidden">
              <div className="scan-line absolute inset-x-0 top-0 h-px" />
              <SystemMonitor metrics={metrics} formatBytes={formatBytes} formatSize={formatSize} />
            </div>

            <div className="glass-panel p-4 relative overflow-hidden min-h-0 flex-1">
              <div className="scan-line absolute inset-x-0 top-0 h-px" />
              <HistoryPanel
                messages={messages}
                activeId={activeSessionId}
                onSelect={(id) => setActiveSessionId(id)}
              />
            </div>
          </aside>
        )}

        <div className="flex-1 flex flex-col min-w-0">
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4"
          >
            {messages.length === 0 && (
              <div className="text-center text-sm text-jarvis-muted mt-8">
                <p className="glow-text">你好，我是 Jarvis。</p>
                <p className="mt-1">我会结合你的屏幕上下文和画像来回答问题。</p>
              </div>
            )}
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex gap-2 group",
                  msg.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                {msg.role === "assistant" && (
                  <div className="w-6 h-6 rounded-full bg-jarvis-primary/20 flex items-center justify-center flex-shrink-0 mt-1 shadow-glow-sm">
                    <Sparkles className="w-3 h-3 text-jarvis-primary" />
                  </div>
                )}
                <div
                  className={cn(
                    "max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed",
                    msg.role === "user"
                      ? "bg-jarvis-primary/15 text-jarvis-foreground border border-jarvis-primary/20"
                      : "bg-jarvis-surface/80 text-jarvis-foreground border-l-2 border-jarvis-primary backdrop-blur-sm"
                  )}
                >
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                  <div className="flex items-center justify-end gap-1 mt-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    {msg.role === "assistant" && (
                      <>
                        <button className="p-1 rounded text-jarvis-muted hover:text-jarvis-primary hover:bg-jarvis-surface">
                          <Copy className="w-3 h-3" />
                        </button>
                        <button className="p-1 rounded text-jarvis-muted hover:text-jarvis-primary hover:bg-jarvis-surface">
                          <Brain className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex gap-2 group justify-start">
                <div className="w-6 h-6 rounded-full bg-jarvis-primary/20 flex items-center justify-center flex-shrink-0 mt-1 shadow-glow-sm">
                  <Sparkles className="w-3 h-3 text-jarvis-primary animate-pulse" />
                </div>
                <div className="bg-jarvis-surface/80 text-jarvis-muted border-l-2 border-jarvis-primary rounded-lg px-3 py-2 text-sm backdrop-blur-sm">
                  正在思考...
                </div>
              </div>
            )}
          </div>

          <div className="p-4 border-t border-jarvis-border/20 relative">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-jarvis-primary/40 to-transparent" />
            <div className="flex gap-2">
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="输入消息，按 Enter 发送..."
                className="flex-1 min-h-[44px] max-h-[120px] bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground resize-none"
                rows={2}
              />
              <Button
                onClick={handleSend}
                disabled={isLoading || !input.trim()}
                className="h-auto px-3 bg-jarvis-primary/20 text-jarvis-primary hover:bg-jarvis-primary/30 border border-jarvis-primary/30"
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </JarvisFrame>
  );
}
