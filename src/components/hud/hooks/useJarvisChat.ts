import { useCallback, useEffect, useRef, useState } from "react";
import { getChatHistory, sendChat, takeScreenshot } from "@/lib/api";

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

const TYPE_INTERVAL = 18;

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
  const typingRef = useRef<number | null>(null);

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

  const typeMessage = useCallback((id: string, fullText: string) => {
    if (typingRef.current) {
      window.clearInterval(typingRef.current);
    }
    let idx = 0;
    typingRef.current = window.setInterval(() => {
      idx += 1;
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, displayContent: fullText.slice(0, idx) } : m))
      );
      if (idx >= fullText.length) {
        if (typingRef.current) window.clearInterval(typingRef.current);
        typingRef.current = null;
      }
    }, TYPE_INTERVAL);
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

    try {
      const resp = await sendChat(text);
      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: resp.content,
        displayContent: "",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      typeMessage(assistantMsg.id, resp.content);
      setStatus("ONLINE");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errorMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: `请求失败：${msg}`,
        displayContent: `请求失败：${msg}`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMsg]);
      setStatus("ONLINE");
    } finally {
      setIsLoading(false);
    }
  }, [input, isLoading, typeMessage]);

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
        displayContent: "",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      typeMessage(assistantMsg.id, assistantMsg.content);
    } catch (err) {
      console.error("截图失败", err);
    } finally {
      setTimeout(() => setStatus("ONLINE"), 1200);
    }
  }, [typeMessage]);

  useEffect(() => {
    return () => {
      if (typingRef.current) window.clearInterval(typingRef.current);
    };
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
