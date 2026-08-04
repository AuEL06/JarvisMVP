import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Eye, EyeOff, FileText, FolderOpen, RefreshCw, RotateCcw, Save } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Slider } from "../ui/slider";
import { Switch } from "../ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Textarea } from "../ui/textarea";
import { JarvisFrame } from "./JarvisFrame";
import { cn } from "../../lib/utils";
import { electronInvoke, isElectron } from "../../lib/electron";
import {
  discoverExternalModels,
  getEvolutionStatus,
  getMemory,
  getSettings,
  getSoul,
  getSoulRevisionDiff,
  getSoulRevisions,
  restoreSoulRevision,
  retryEvolution,
  saveSettings,
  saveSoul,
  type EvolutionState,
  type JarvisSettingsUpdate,
  type SoulDocument,
  type SoulRevision,
} from "../../lib/api";

interface SettingsWindowProps {
  onClose?: () => void;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function SettingsWindow({ onClose }: SettingsWindowProps) {
  const [autoStart, setAutoStart] = useState(true);
  const [screenshotEnabled, setScreenshotEnabled] = useState(false);
  const [interval, setInterval] = useState([15]);
  const [chatProvider, setChatProvider] = useState<"external" | "local">("external");
  const [ollamaUrl, setOllamaUrl] = useState("http://localhost:11434");
  const [textModel, setTextModel] = useState("qwen2.5:7b");
  const [visionModel, setVisionModel] = useState("qwen3-vl:8b-instruct");
  const [externalProtocol, setExternalProtocol] = useState<"openai" | "anthropic">("openai");
  const [externalUrl, setExternalUrl] = useState("https://api.openai.com/v1");
  const [externalModel, setExternalModel] = useState("gpt-5-mini");
  const [externalKey, setExternalKey] = useState("");
  const [externalConfigured, setExternalConfigured] = useState(false);
  const [externalKeyDirty, setExternalKeyDirty] = useState(false);
  const [showExternalKey, setShowExternalKey] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [detectedProvider, setDetectedProvider] = useState<string | null>(null);
  const [modelDiscoveryBusy, setModelDiscoveryBusy] = useState(false);
  const [modelDiscoveryMessage, setModelDiscoveryMessage] = useState<string | null>(null);
  const [modelDiscoveryError, setModelDiscoveryError] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [memoryCount, setMemoryCount] = useState<number | null>(null);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [soul, setSoul] = useState<SoulDocument | null>(null);
  const [soulContent, setSoulContent] = useState("");
  const [revisions, setRevisions] = useState<SoulRevision[]>([]);
  const [evolution, setEvolution] = useState<EvolutionState | null>(null);
  const [selectedDiff, setSelectedDiff] = useState<{ id: number; content: string } | null>(null);
  const [restoreCandidate, setRestoreCandidate] = useState<SoulRevision | null>(null);
  const [soulBusy, setSoulBusy] = useState(false);
  const [soulMessage, setSoulMessage] = useState<string | null>(null);
  const [soulError, setSoulError] = useState<string | null>(null);

  const refreshSoul = useCallback(async () => {
    try {
      const [document, history, status] = await Promise.all([
        getSoul(), getSoulRevisions(), getEvolutionStatus(),
      ]);
      setSoul(document);
      setSoulContent(document.content);
      setRevisions(history);
      setEvolution(status);
      setSoulError(null);
    } catch (error) {
      setSoulError(errorText(error));
    }
  }, []);

  useEffect(() => {
    getSettings().then((settings) => {
      setAutoStart(settings.auto_start);
      setScreenshotEnabled(settings.screenshot_enabled);
      setInterval([settings.screenshot_interval]);
      setChatProvider(settings.chat_provider);
      setOllamaUrl(settings.ollama_url);
      setTextModel(settings.text_model);
      setVisionModel(settings.vision_model);
      setExternalProtocol(settings.external_api_protocol);
      setExternalUrl(settings.external_api_url);
      setExternalModel(settings.external_api_model);
      setExternalConfigured(settings.external_api_key_configured);
      setExternalKey("");
      setExternalKeyDirty(false);
    }).catch((error) => setSettingsMessage(errorText(error)));
    getMemory(undefined, 200)
      .then((items) => setMemoryCount(items.length))
      .catch((error) => setMemoryError(errorText(error)));
    void refreshSoul();
  }, [refreshSoul]);

  useEffect(() => {
    if (evolution?.state !== "processing") return;
    const timer = window.setInterval(() => {
      getEvolutionStatus().then(setEvolution).catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [evolution?.state]);

  const invalidateModelDiscovery = () => {
    setDiscoveredModels([]);
    setDetectedProvider(null);
    setModelDiscoveryMessage(null);
    setModelDiscoveryError(null);
  };

  const handleModelDiscovery = async () => {
    setModelDiscoveryBusy(true);
    setModelDiscoveryMessage(null);
    setModelDiscoveryError(null);
    try {
      const result = await discoverExternalModels({
        protocol: externalProtocol,
        base_url: externalUrl,
        ...(externalKeyDirty ? { api_key: externalKey } : {}),
      });
      setDiscoveredModels(result.models);
      setDetectedProvider(result.provider);
      setModelDiscoveryMessage(
        `已识别 ${result.provider}，发现 ${result.models.length} 个模型${result.source === "catalog" ? "（厂家目录）" : ""}`,
      );
      if (result.warning) setModelDiscoveryError(result.warning);
    } catch (error) {
      setDiscoveredModels([]);
      setDetectedProvider(null);
      setModelDiscoveryError(errorText(error));
    } finally {
      setModelDiscoveryBusy(false);
    }
  };

  const handleSettingsSave = async () => {
    setSettingsBusy(true);
    setSettingsMessage(null);
    try {
      const update: JarvisSettingsUpdate = {
        chat_provider: chatProvider,
        screenshot_enabled: screenshotEnabled,
        screenshot_interval: interval[0],
        auto_start: autoStart,
        ollama_url: ollamaUrl,
        vision_model: visionModel,
        text_model: textModel,
        external_api_protocol: externalProtocol,
        external_api_url: externalUrl,
        external_api_model: externalModel,
      };
      if (externalKeyDirty) update.external_api_key = externalKey;
      const saved = await saveSettings(update);
      setScreenshotEnabled(saved.screenshot_enabled);
      setExternalConfigured(saved.external_api_key_configured ?? externalConfigured);
      setExternalKey("");
      setExternalKeyDirty(false);
      setShowExternalKey(false);
      setSettingsMessage("设置已保存");
    } catch (error) {
      setSettingsMessage(errorText(error));
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleSoulSave = async () => {
    setSoulBusy(true);
    setSoulMessage(null);
    setSoulError(null);
    try {
      const document = await saveSoul(soulContent);
      setSoul(document);
      setSoulContent(document.content);
      setRevisions(await getSoulRevisions());
      setSoulMessage("灵魂文件已保存并创建版本");
    } catch (error) {
      setSoulError(errorText(error));
    } finally {
      setSoulBusy(false);
    }
  };

  const handleOpenSoul = async () => {
    if (await electronInvoke("open-soul-file") !== true) {
      setSoulError("无法打开 soul.md；请确认文件存在且系统已关联 Markdown 编辑器");
    }
  };

  const handleDiff = async (revisionId: number) => {
    setSoulError(null);
    try {
      setSelectedDiff({ id: revisionId, content: await getSoulRevisionDiff(revisionId) });
    } catch (error) {
      setSoulError(errorText(error));
    }
  };

  const handleRestore = async () => {
    if (!restoreCandidate) return;
    setSoulBusy(true);
    setSoulError(null);
    try {
      const document = await restoreSoulRevision(restoreCandidate.id);
      setSoul(document);
      setSoulContent(document.content);
      setRevisions(await getSoulRevisions());
      setSoulMessage(`已恢复版本 #${restoreCandidate.id}`);
      setRestoreCandidate(null);
    } catch (error) {
      setSoulError(errorText(error));
    } finally {
      setSoulBusy(false);
    }
  };

  const handleEvolutionRetry = async () => {
    setSoulError(null);
    try {
      setEvolution(await retryEvolution());
      setSoulMessage("已提交演化重试");
    } catch (error) {
      setSoulError(errorText(error));
    }
  };

  return (
    <JarvisFrame title="设置" status="online" onClose={onClose} className="w-[560px] h-[680px]" contentClassName="p-4 flex flex-col">
      <Tabs defaultValue="general" className="w-full flex-1 flex flex-col min-h-0">
        <TabsList className="grid grid-cols-5 bg-jarvis-surface/50 border border-jarvis-border/20 mb-4 shrink-0">
          {[["general", "通用"], ["model", "模型"], ["soul", "灵魂"], ["memory", "记忆"], ["about", "关于"]].map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="data-[state=active]:bg-jarvis-primary/20 data-[state=active]:text-jarvis-primary">{label}</TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="general" className="flex-1 mt-0 overflow-y-auto custom-scrollbar pr-1 space-y-4">
          <section className="flex items-center justify-between p-3 bg-jarvis-surface/30 border border-jarvis-border/20">
            <div><Label className="text-jarvis-foreground">开机自启</Label><p className="text-xs text-jarvis-muted">登录 Windows 时自动启动 Jarvis</p></div>
            <Switch checked={autoStart} onCheckedChange={(checked) => { setAutoStart(checked); if (isElectron()) void electronInvoke("set-auto-start", { enabled: checked }); }} />
          </section>
          <section className="space-y-3 p-3 bg-jarvis-surface/30 border border-jarvis-border/20">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="scheduled-screenshots" className="text-jarvis-foreground">定时屏幕截图</Label>
                <p className="text-xs text-jarvis-muted">{screenshotEnabled ? "已开启" : "已关闭（默认）"}</p>
              </div>
              <Switch id="scheduled-screenshots" checked={screenshotEnabled} onCheckedChange={setScreenshotEnabled} />
            </div>
            <div className="space-y-2">
              <Label className="text-jarvis-foreground">截图间隔：{interval[0]} 秒</Label>
              <Slider disabled={!screenshotEnabled} value={interval} onValueChange={(value) => setInterval(Array.isArray(value) ? [...value] : [value])} min={5} max={60} step={5} />
              <p className="text-xs text-jarvis-muted">处理耗时增加时，后端会自动延长间隔。</p>
            </div>
            <p className="text-[10px] leading-relaxed text-jarvis-muted">
              启用后，Jarvis 会定时截取主显示器并记录前台窗口信息。PNG 保存在本地用户数据目录的 data/screenshots 文件夹，图像由本机 Ollama 视觉模型处理，不会自动上传到云端。关闭后仍可使用手动截图。
            </p>
          </section>
          <SaveSettingsButton busy={settingsBusy} onClick={handleSettingsSave} />
          {settingsMessage && <p role="status" className="text-xs text-jarvis-muted">{settingsMessage}</p>}
        </TabsContent>

        <TabsContent value="model" className="flex-1 mt-0 overflow-y-auto custom-scrollbar pr-1 space-y-4">
          <Field label="对话提供方">
            <select aria-label="对话提供方" value={chatProvider} onChange={(event) => setChatProvider(event.target.value as "external" | "local")} className="h-9 w-full rounded-md border border-jarvis-border/30 bg-jarvis-bg px-3 text-sm text-jarvis-foreground">
              <option value="external">外部 API（默认）</option>
              <option value="local">本地 Ollama</option>
            </select>
          </Field>

          {chatProvider === "external" ? <section className="space-y-3 p-3 bg-jarvis-surface/30 border border-jarvis-border/20">
            <Field label="外部 API 协议">
              <select aria-label="外部 API 协议" value={externalProtocol} onChange={(event) => {
                const protocol = event.target.value as "openai" | "anthropic";
                setExternalProtocol(protocol);
                invalidateModelDiscovery();
                if (protocol === "anthropic" && externalUrl === "https://api.openai.com/v1") setExternalUrl("https://api.anthropic.com");
                if (protocol === "openai" && externalUrl === "https://api.anthropic.com") setExternalUrl("https://api.openai.com/v1");
              }} className="h-9 w-full rounded-md border border-jarvis-border/30 bg-jarvis-bg px-3 text-sm text-jarvis-foreground">
                <option value="openai">OpenAI-compatible（GPT、Moonshot、DeepSeek、通义等）</option>
                <option value="anthropic">Anthropic Messages（Claude）</option>
              </select>
            </Field>
            <Field label="API 地址"><Input aria-label="外部 API 地址" value={externalUrl} onChange={(event) => { setExternalUrl(event.target.value); invalidateModelDiscovery(); }} placeholder={externalProtocol === "anthropic" ? "https://api.anthropic.com" : "https://api.openai.com/v1"} className="bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground" /></Field>
            <Field label="外部 API Key">
              <div className="flex gap-2"><Input aria-label="外部 API Key" type={showExternalKey ? "text" : "password"} value={externalKey} placeholder={externalConfigured ? "已配置；输入新密钥以替换" : "输入密钥"} onChange={(event) => { setExternalKey(event.target.value); setExternalKeyDirty(true); invalidateModelDiscovery(); }} className="bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground" />
                <Button type="button" variant="outline" size="icon" aria-label="切换密钥可见性" onClick={() => setShowExternalKey((value) => !value)} className="border-jarvis-border/30">{showExternalKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</Button></div>
              <div className="flex items-center justify-between gap-2 text-[10px] text-jarvis-muted">
                <span>{externalConfigured ? "已安全保存；应用不会回显现有密钥" : "尚未配置"}</span>
                {externalConfigured && <Button type="button" variant="ghost" size="sm" onClick={() => { setExternalKey(""); setExternalKeyDirty(true); invalidateModelDiscovery(); }} className="h-7 text-jarvis-danger">清除已保存密钥</Button>}
              </div>
            </Field>
            <Button type="button" variant="outline" onClick={handleModelDiscovery} disabled={modelDiscoveryBusy || !externalUrl.trim() || (externalKeyDirty ? !externalKey.trim() : !externalConfigured)} className="w-full border-jarvis-primary/40 text-jarvis-primary">
              <RefreshCw className={cn("w-4 h-4 mr-2", modelDiscoveryBusy && "animate-spin")} />{modelDiscoveryBusy ? "检测中..." : "检测模型"}
            </Button>
            <p className="text-[10px] leading-relaxed text-jarvis-muted">检测时只会把 Key 作为认证信息发送到上方 API 地址并读取模型列表，不会发送聊天内容或逐个调用模型。</p>
            <Field label="外部模型">
              <ExternalModelPicker
                value={externalModel}
                models={discoveredModels}
                placeholder={externalProtocol === "anthropic" ? "选择或输入 Claude 模型 ID" : "检测后选择或手动输入模型 ID"}
                onChange={setExternalModel}
              />
            </Field>
            {(modelDiscoveryMessage || modelDiscoveryError) && <div role="status" className={cn("text-[10px] leading-relaxed border p-2", modelDiscoveryError && !modelDiscoveryMessage ? "text-jarvis-danger border-jarvis-danger/30" : "text-jarvis-muted border-jarvis-border/20")}>
              {modelDiscoveryMessage && <p>{modelDiscoveryMessage}</p>}
              {modelDiscoveryError && <p className={modelDiscoveryMessage ? "text-jarvis-warning" : undefined}>{modelDiscoveryError}</p>}
              {detectedProvider && <p>模型是否可调用及计费状态以提供方账户为准。</p>}
            </div>}
            <p className="text-[10px] leading-relaxed text-jarvis-muted">对话提示、最近聊天上下文和灵魂配置会发送给所选外部服务。请求失败时会显示原提供方错误，不会静默切换到本地模型。</p>
          </section> : <section className="space-y-3 p-3 bg-jarvis-surface/30 border border-jarvis-border/20">
            <Field label="Ollama 地址"><Input aria-label="Ollama 地址" value={ollamaUrl} onChange={(event) => setOllamaUrl(event.target.value)} className="bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground" /></Field>
            <Field label="本地文本模型"><Input aria-label="本地文本模型" value={textModel} onChange={(event) => setTextModel(event.target.value)} className="bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground" /></Field>
            <p className="text-[10px] text-jarvis-muted">本地模式不会调用外部对话 API；失败时会直接显示 Ollama 错误。</p>
          </section>}

          <section className="space-y-3 p-3 bg-jarvis-surface/30 border border-jarvis-border/20">
            <Field label="本地视觉模型"><Input aria-label="本地视觉模型" value={visionModel} onChange={(event) => setVisionModel(event.target.value)} className="bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground" /></Field>
            <p className="text-[10px] text-jarvis-muted">屏幕截图始终由本地 Ollama 视觉模型处理，不随对话提供方切换。</p>
          </section>
          <SaveSettingsButton busy={settingsBusy} onClick={handleSettingsSave} />
          {settingsMessage && <p role="status" className="text-xs text-jarvis-muted">{settingsMessage}</p>}
        </TabsContent>

        <TabsContent value="soul" className="flex-1 mt-0 overflow-y-auto custom-scrollbar pr-1 space-y-4">
          <SoulEditor document={soul} content={soulContent} busy={soulBusy} onChange={setSoulContent} onOpen={handleOpenSoul} onSave={handleSoulSave} onRefresh={refreshSoul} />
          {(soulError || soulMessage) && <p role="status" className={cn("text-xs p-2 border break-words", soulError ? "text-jarvis-danger border-jarvis-danger/30" : "text-jarvis-success border-jarvis-success/30")}>{soulError || soulMessage}</p>}
          <EvolutionPanel state={evolution} onRetry={handleEvolutionRetry} />
          <RevisionList revisions={revisions} onDiff={handleDiff} onRestore={setRestoreCandidate} />
          {selectedDiff && <pre aria-label={`版本 ${selectedDiff.id} 差异`} className="max-h-40 overflow-auto p-2 border border-jarvis-border/20 bg-jarvis-bg text-[9px] text-jarvis-muted whitespace-pre-wrap break-words">{selectedDiff.content || "该版本没有文本差异"}</pre>}
          {restoreCandidate && <RestoreConfirmation revision={restoreCandidate} busy={soulBusy} onCancel={() => setRestoreCandidate(null)} onConfirm={handleRestore} />}
        </TabsContent>

        <TabsContent value="memory" className="flex-1 mt-0 overflow-y-auto custom-scrollbar pr-1 space-y-4">
          <section className="p-3 bg-jarvis-surface/30 border border-jarvis-border/20 space-y-2">
            <Label className="text-jarvis-foreground">本地记忆状态</Label>
            <p className="text-xs text-jarvis-muted">{memoryError || (memoryCount == null ? "正在读取..." : `已读取 ${memoryCount} 条记忆事实${memoryCount === 200 ? "（仅显示最近 200 条）" : ""}`)}</p>
            <p className="text-[10px] text-jarvis-muted">数据库位置由后端 JARVIS_DB_DIR 配置管理。</p>
          </section>
          <Button type="button" variant="outline" disabled className="w-full border-jarvis-border/30 text-jarvis-muted">数据清理未启用</Button>
          <p className="text-[10px] text-jarvis-muted">为避免误删聊天记录和灵魂版本，当前版本不提供整库清理操作。</p>
        </TabsContent>

        <TabsContent value="about" className="flex-1 mt-0 overflow-y-auto custom-scrollbar pr-1">
          <div className="text-center py-8"><div className="w-16 h-16 mx-auto rounded-full bg-jarvis-primary/20 flex items-center justify-center mb-4"><span className="text-2xl font-bold text-jarvis-primary glow-text">J</span></div><h3 className="text-xl font-semibold text-jarvis-foreground mb-1">JarvisMVP</h3><p className="text-sm text-jarvis-muted">版本 0.1.0 · Windows 桌面 AI 助手</p></div>
        </TabsContent>
      </Tabs>
    </JarvisFrame>
  );
}

function ExternalModelPicker({ value, models, placeholder, onChange }: {
  value: string;
  models: string[];
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleModels = normalizedQuery
    ? models.filter((model) => model.toLocaleLowerCase().includes(normalizedQuery))
    : models;

  useEffect(() => {
    if (models.length === 0) {
      setOpen(false);
      setQuery("");
    }
  }, [models.length]);

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input aria-label="外部模型" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground" />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={models.length === 0}
          aria-label={open ? "收起模型列表" : "展开模型列表"}
          aria-expanded={open}
          aria-controls="external-model-listbox"
          onClick={() => {
            setOpen((current) => !current);
            if (!open) setQuery("");
          }}
          className="shrink-0 border-jarvis-border/30"
        >
          <ChevronDown className={cn("w-4 h-4 transition-transform", open && "rotate-180")} />
        </Button>
      </div>
      {models.length > 0 && <p className="text-[10px] text-jarvis-muted">已检测 {models.length} 个模型，点击右侧按钮查看全部。</p>}
      {open && <div className="border border-jarvis-border/30 bg-jarvis-bg p-2 space-y-2">
        <Input aria-label="搜索模型" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="输入名称筛选模型" className="h-8 bg-jarvis-surface/40 border-jarvis-border/30 text-jarvis-foreground" />
        <div id="external-model-listbox" role="listbox" aria-label="可用模型" className="max-h-44 overflow-y-scroll custom-scrollbar pr-1 space-y-1">
          {visibleModels.map((model) => (
            <button
              key={model}
              type="button"
              role="option"
              aria-selected={model === value}
              onClick={() => { onChange(model); setOpen(false); setQuery(""); }}
              className={cn(
                "w-full px-2 py-1.5 text-left text-xs border transition-colors break-all",
                model === value
                  ? "border-jarvis-primary/50 bg-jarvis-primary/15 text-jarvis-primary"
                  : "border-transparent bg-jarvis-surface/30 text-jarvis-foreground hover:border-jarvis-border/40 hover:bg-jarvis-surface/60",
              )}
            >
              {model}
            </button>
          ))}
          {visibleModels.length === 0 && <p className="px-2 py-3 text-xs text-jarvis-muted">没有匹配的模型；仍可在上方手动输入模型 ID。</p>}
        </div>
      </div>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label className="text-jarvis-foreground">{label}</Label>
      {children}
    </div>
  );
}

function SaveSettingsButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <Button type="button" onClick={onClick} disabled={busy} className="w-full bg-jarvis-primary/20 text-jarvis-primary border border-jarvis-primary/30">
      <Save className="w-4 h-4 mr-2" />{busy ? "保存中..." : "保存设置"}
    </Button>
  );
}

function SoulEditor({ document, content, busy, onChange, onOpen, onSave, onRefresh }: { document: SoulDocument | null; content: string; busy: boolean; onChange: (value: string) => void; onOpen: () => void; onSave: () => void; onRefresh: () => void }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div><Label className="text-jarvis-foreground">soul.md</Label><p className="text-[10px] text-jarvis-muted">核心人格与自动进化区的唯一权威文件</p></div>
        <Button type="button" variant="outline" size="sm" onClick={onOpen} className="border-jarvis-border/30"><FolderOpen className="w-3.5 h-3.5 mr-1.5" />打开文件</Button>
      </div>
      <Textarea aria-label="灵魂文件内容" value={content} onChange={(event) => onChange(event.target.value)} className="min-h-[210px] resize-none bg-jarvis-bg border-jarvis-border/30 text-jarvis-foreground font-mono text-xs leading-relaxed" />
      <div className="flex justify-between gap-2 text-[10px] text-jarvis-muted">
        <span>核心哈希 {document?.core_hash.slice(0, 12) || "未加载"}</span>
        <span>{document ? new Date(document.updated_at).toLocaleString("zh-CN", { hour12: false }) : ""}</span>
      </div>
      <div className="flex gap-2">
        <Button type="button" onClick={onSave} disabled={busy || !content.trim()} className="flex-1 bg-jarvis-primary/20 text-jarvis-primary border border-jarvis-primary/30"><Save className="w-4 h-4 mr-2" />{busy ? "处理中..." : "保存灵魂"}</Button>
        <Button type="button" variant="outline" size="icon" onClick={onRefresh} title="重新读取" className="border-jarvis-border/30"><RefreshCw className="w-4 h-4" /></Button>
      </div>
    </section>
  );
}

function EvolutionPanel({ state, onRetry }: { state: EvolutionState | null; onRetry: () => void }) {
  return (
    <section className="p-3 bg-jarvis-surface/30 border border-jarvis-border/20 space-y-3">
      <div className="flex justify-between"><Label className="text-jarvis-foreground">自动演化</Label><span className="text-xs text-jarvis-primary uppercase">{state?.state || "未加载"}</span></div>
      <div className="grid grid-cols-2 gap-2 text-[10px] text-jarvis-muted">
        <span>水位线 <b className="text-jarvis-foreground">{state?.last_processed_id ?? "--"}</b></span>
        <span>待处理 <b className="text-jarvis-foreground">{state?.pending_count ?? "--"}</b></span>
        <span className="col-span-2">提供方 <b className="text-jarvis-foreground">{state?.provider || "未选择"}</b></span>
      </div>
      {state?.error && <p className="text-xs text-jarvis-danger break-words">{state.error}</p>}
      <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={state?.state === "processing"} className="w-full border-jarvis-border/30"><RefreshCw className="w-3.5 h-3.5 mr-2" />手动重试</Button>
    </section>
  );
}

function RevisionList({ revisions, onDiff, onRestore }: { revisions: SoulRevision[]; onDiff: (id: number) => void; onRestore: (revision: SoulRevision) => void }) {
  return (
    <section className="space-y-2">
      <Label className="text-jarvis-foreground">版本历史</Label>
      {revisions.map((revision) => (
        <div key={revision.id} className="p-2.5 border border-jarvis-border/20 bg-jarvis-surface/20 space-y-2">
          <div className="flex justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-jarvis-foreground truncate">#{revision.id} {revision.summary}</p>
              <p className="text-[9px] text-jarvis-muted">{revision.status} · {revision.provider || "手动编辑"} · 消息 {revision.source_start_id ?? "--"}-{revision.source_end_id ?? "--"}</p>
            </div>
            <span className="text-[9px] text-jarvis-muted shrink-0">{new Date(revision.created_at).toLocaleDateString("zh-CN")}</span>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onDiff(revision.id)} className="h-7 flex-1 border-jarvis-border/30"><FileText className="w-3 h-3 mr-1" />差异</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => onRestore(revision)} className="h-7 flex-1 border-jarvis-border/30"><RotateCcw className="w-3 h-3 mr-1" />恢复</Button>
          </div>
        </div>
      ))}
      {revisions.length === 0 && <p className="text-xs text-jarvis-muted">暂无灵魂版本</p>}
    </section>
  );
}

function RestoreConfirmation({ revision, busy, onCancel, onConfirm }: { revision: SoulRevision; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <section role="alertdialog" aria-label="确认恢复灵魂版本" className="p-3 border border-jarvis-warning/40 bg-jarvis-warning/5 space-y-3">
      <p className="text-xs text-jarvis-foreground">确认恢复版本 #{revision.id}？当前内容会先自动保存为新版本。</p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="flex-1 border-jarvis-border/30">取消</Button>
        <Button type="button" size="sm" onClick={onConfirm} disabled={busy} className="flex-1 bg-jarvis-warning/20 text-jarvis-warning border border-jarvis-warning/30">确认恢复</Button>
      </div>
    </section>
  );
}
