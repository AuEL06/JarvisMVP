import { useEffect, useRef } from "react";
import { Send } from "lucide-react";
import type { Message } from "./hooks/useJarvisChat";

interface ChatPanelProps {
  messages: Message[];
  input: string;
  setInput: (value: string) => void;
  isLoading: boolean;
  onSend: () => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
}

const suggestions = [
  "系统状态报告",
  "今天天气怎么样",
  "给我三条 AI 新闻",
  "神经核心负荷",
];

export function ChatPanel({
  messages,
  input,
  setInput,
  isLoading,
  onSend,
  onKeyDown,
}: ChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length > 0 && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  return (
    <div className="comms-panel">
      <div className="section-heading">
        <span>COMMS</span>
        <i>//</i>
        <b>对话频道</b>
      </div>

      <div ref={scrollRef} className="message-stream" aria-live="polite">
        {messages.length === 0 && !isLoading && (
          <div className="panel-empty-state" role="status">通信频道待命 · 暂无历史消息</div>
        )}
        {messages.map((message) => (
          <article key={message.id} className={`message-block ${message.role}`}>
            <div className="message-author">
              {message.role === "assistant" ? "JARVIS" : "YOU"}
            </div>
            <div className="message-copy">
              {message.displayContent ?? message.content}
              {message.role === "assistant" && message.displayContent !== message.content && (
                <span className="typing-cursor" aria-hidden="true" />
              )}
            </div>
          </article>
        ))}

        {isLoading && (
          <article className="message-block assistant loading-message">
            <div className="message-author">JARVIS</div>
            <div className="message-copy">正在处理数据流<span className="typing-cursor" aria-hidden="true" /></div>
          </article>
        )}
      </div>

      <div className="quick-commands" aria-label="快捷指令">
        {suggestions.map((suggestion) => (
          <button key={suggestion} type="button" onClick={() => setInput(suggestion)}>
            {suggestion}
          </button>
        ))}
      </div>

      <div className="command-entry">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="输入指令..."
          rows={1}
          aria-label="输入指令"
        />
        <button
          type="button"
          onClick={onSend}
          disabled={isLoading || !input.trim()}
          aria-label="发送"
          title="发送"
        >
          <Send size={16} />
          <span>SEND</span>
        </button>
      </div>
    </div>
  );
}
