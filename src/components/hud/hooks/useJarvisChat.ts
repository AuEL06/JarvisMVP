import { useCallback, useEffect, useState } from "react";
import { getChatHistory, sendChatStream, takeScreenshot } from "@/lib/api";

export type JarvisStatus = "ONLINE" | "THINKING..." | "ANALYZING..." | "LISTENING";

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  displayContent?: string;
}

export interface UseJarvisChatReturn {
  messages: Message[];
  input: string;
  setInput: (v: string) => void;
  isLoading: boolean;
  status: JarvisStatus;
  setStatus: (s: JarvisStatus) => void;
  handleSend: () => Promise<void>;
  handleKeyDown: (e: React.KeyboardEvent) => void;
  handleCoreClick: () => Promise<void>;
}

interface HistoryRow {
  id: number;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export function useJarvisChat(): UseJarvisChatReturn {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState<JarvisStatus>("ONLINE");

  useEffect(() => {
    getChatHistory(50)
      .then((rows: HistoryRow[]) => {
        const loaded = rows.map((row) => ({
          id: String(row.id),
          role: row.role,
          content: row.content,
          timestamp: new Date(row.created_at),
          displayContent: row.content,
        }));
        setMessages(loaded);
      })
      .catch((err: Error) => console.error("加载聊天记录失败", err));
  }, []);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || isLoading) return;
    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: text,
      displayContent: text,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);
    setStatus("THINKING...");
    const assistantId = `${Date.now()}-assistant`;
    const assistantMsg: Message = {
      id: assistantId,
      role: "assistant",
      content: "",
      displayContent: "",
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, assistantMsg]);
    let receivedText = false;

    try {
      await sendChatStream(text, {
        onStart: ({ model }) => {
          const content = `已连接 ${model}，等待模型输出…`;
          setMessages((prev) => prev.map((message) => (
            message.id === assistantId ? { ...message, content, displayContent: content } : message
          )));
        },
        onDelta: (chunk) => {
          const append = receivedText;
          receivedText = true;
          setMessages((prev) => prev.map((message) => {
            if (message.id !== assistantId) return message;
            const content = append ? message.content + chunk : chunk;
            return { ...message, content, displayContent: content };
          }));
        },
      });
      setStatus("ONLINE");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const content = `请求失败：${msg}`;
      setMessages((prev) => prev.map((message) => (
        message.id === assistantId ? { ...message, content, displayContent: content } : message
      )));
      setStatus("ONLINE");
    } finally {
      setIsLoading(false);
    }
  }, [input, isLoading]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  const handleCoreClick = useCallback(async () => {
    setStatus("ANALYZING...");
    try {
      await takeScreenshot();
      const assistantMsg: Message = {
        id: Date.now().toString(),
        role: "assistant",
        content: "已截取屏幕画面，正在分析视觉内容。",
        displayContent: "已截取屏幕画面，正在分析视觉内容。",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      console.error("截图失败", err);
    } finally {
      setTimeout(() => setStatus("ONLINE"), 1200);
    }
  }, []);

  return {
    messages,
    input,
    setInput,
    isLoading,
    status,
    setStatus,
    handleSend,
    handleKeyDown,
    handleCoreClick,
  };
}
