import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileText,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  exportLogs,
  getLogs,
  type LogCategory,
  type LogFilters,
  type LogPage,
  type LogSeverity,
} from "@/lib/api";

const categories: Array<{ value: "" | LogCategory; label: string }> = [
  { value: "", label: "全部类别" },
  { value: "chat", label: "对话" },
  { value: "screenshot", label: "截图" },
  { value: "memory", label: "记忆" },
  { value: "soul", label: "灵魂" },
  { value: "evolution", label: "进化" },
  { value: "provider", label: "提供方" },
  { value: "system", label: "系统" },
];

const severities: Array<{ value: "" | LogSeverity; label: string }> = [
  { value: "", label: "全部级别" },
  { value: "info", label: "信息" },
  { value: "warning", label: "警告" },
  { value: "error", label: "错误" },
];

function timestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { hour12: false });
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function LogsView() {
  const [category, setCategory] = useState<"" | LogCategory>("");
  const [severity, setSeverity] = useState<"" | LogSeverity>("");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<Array<string | null>>([]);
  const [page, setPage] = useState<LogPage>({ items: [], next_cursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"json" | "text" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  const filters = useMemo<LogFilters>(() => ({
    category: category || undefined,
    severity: severity || undefined,
    query: appliedQuery || undefined,
  }), [appliedQuery, category, severity]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void getLogs({ ...filters, cursor: cursor || undefined, limit: 50 })
      .then((result) => { if (!cancelled) setPage(result); })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [cursor, filters, refresh]);

  const resetPagination = () => {
    setCursor(null);
    setCursorStack([]);
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setAppliedQuery(query.trim());
    resetPagination();
  };

  const changeCategory = (value: "" | LogCategory) => {
    setCategory(value);
    resetPagination();
  };

  const changeSeverity = (value: "" | LogSeverity) => {
    setSeverity(value);
    resetPagination();
  };

  const nextPage = () => {
    if (!page.next_cursor) return;
    setCursorStack((current) => [...current, cursor]);
    setCursor(page.next_cursor);
  };

  const previousPage = () => {
    if (cursorStack.length === 0) return;
    setCursor(cursorStack[cursorStack.length - 1]);
    setCursorStack((current) => current.slice(0, -1));
  };

  const download = async (format: "json" | "text") => {
    setExporting(format);
    setExportError(null);
    try {
      const result = await exportLogs(format, filters);
      saveBlob(result.blob, result.filename);
    } catch (reason) {
      setExportError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setExporting(null);
    }
  };

  return (
    <main className="logs-view" aria-label="统一日志">
      <header className="logs-header">
        <div><span>LOG STREAM / NORMALIZED</span><h1>事件与记忆记录</h1></div>
        <div className="logs-export-actions">
          <button type="button" title="导出 JSON" onClick={() => void download("json")} disabled={exporting !== null}>
            <FileJson size={15} /> JSON
          </button>
          <button type="button" title="导出文本" onClick={() => void download("text")} disabled={exporting !== null}>
            <FileText size={15} /> TEXT
          </button>
        </div>
      </header>

      <div className="logs-toolbar">
        <select aria-label="日志类别" value={category} onChange={(event) => changeCategory(event.target.value as "" | LogCategory)}>
          {categories.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select aria-label="日志级别" value={severity} onChange={(event) => changeSeverity(event.target.value as "" | LogSeverity)}>
          {severities.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <form onSubmit={submitSearch}>
          <Search size={14} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索来源、摘要或详情" aria-label="搜索日志" />
          <button type="submit">检索</button>
        </form>
        <button className="logs-icon-button" type="button" title="刷新" aria-label="刷新日志" onClick={() => setRefresh((value) => value + 1)}>
          <RefreshCw size={15} />
        </button>
      </div>

      {(error || exportError) && (
        <div className="logs-alert"><AlertTriangle size={14} /> {error || exportError}</div>
      )}

      <section className="logs-stream" aria-live="polite" aria-busy={loading}>
        {page.items.map((entry) => (
          <article className={`log-entry severity-${entry.severity}`} key={entry.id}>
            <div className="log-entry-meta">
              <span className="log-severity">{entry.severity}</span>
              <span>{entry.category}</span>
              <time>{timestamp(entry.timestamp)}</time>
              <code>{entry.source}</code>
            </div>
            <p>{entry.summary}</p>
            {(entry.details || entry.entity_ref) && (
              <details>
                <summary>结构化详情</summary>
                {entry.entity_ref && <span>REF: {entry.entity_ref}</span>}
                {entry.details && <pre>{JSON.stringify(entry.details, null, 2)}</pre>}
              </details>
            )}
          </article>
        ))}
        {loading && <div className="logs-state"><RefreshCw size={16} className="logs-spin" /> 正在读取日志</div>}
        {!loading && !error && page.items.length === 0 && <div className="logs-state">当前筛选条件下没有日志</div>}
      </section>

      <footer className="logs-pagination">
        <span>第 {cursorStack.length + 1} 页 · 本页 {page.items.length} 条</span>
        <div>
          <button type="button" onClick={previousPage} disabled={cursorStack.length === 0 || loading}><ChevronLeft size={15} /> 上一页</button>
          <button type="button" onClick={nextPage} disabled={!page.next_cursor || loading}>下一页 <ChevronRight size={15} /></button>
        </div>
        <span className="logs-filter-summary"><Download size={12} /> 导出范围与当前筛选一致</span>
      </footer>
    </main>
  );
}
