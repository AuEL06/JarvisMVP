import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EvolutionState, SoulRevision } from "@/lib/api";
import { SettingsWindow } from "./SettingsWindow";

const api = vi.hoisted(() => ({
  discoverExternalModels: vi.fn(),
  getEvolutionStatus: vi.fn(),
  getMemory: vi.fn(),
  getSettings: vi.fn(),
  getSoul: vi.fn(),
  getSoulRevisionDiff: vi.fn(),
  getSoulRevisions: vi.fn(),
  restoreSoulRevision: vi.fn(),
  retryEvolution: vi.fn(),
  saveSettings: vi.fn(),
  saveSoul: vi.fn(),
}));
const electronInvoke = vi.hoisted(() => vi.fn());

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  ...api,
}));
vi.mock("../../lib/electron", () => ({
  electronInvoke,
  isElectron: () => true,
}));

const originalContent = "# Core Identity\n\nCalm and precise\n\n# Evolving Context\n\nConcise replies\n";
const editedContent = "# Core Identity\n\nUser-edited core\n\n# Evolving Context\n\nDetailed replies\n";
const restoredContent = "# Core Identity\n\nHistoric core\n\n# Evolving Context\n\nHistoric context\n";

const revisions: SoulRevision[] = [{
  id: 3,
  created_at: "2026-07-31T10:00:00Z",
  provider: null,
  source_start_id: null,
  source_end_id: null,
  summary: "Manual soul edit",
  old_hash: "old-3",
  new_hash: "new-3",
  status: "applied",
}, {
  id: 8,
  created_at: "2026-07-31T11:00:00Z",
  provider: "local-model",
  source_start_id: 40,
  source_end_id: 55,
  summary: "Learned response style",
  old_hash: "old-8",
  new_hash: "new-8",
  status: "applied",
}];

function evolution(state: EvolutionState["state"], error: string | null = null): EvolutionState {
  return {
    state,
    last_processed_id: 55,
    pending_count: state === "processing" ? 4 : 0,
    provider: "local-model",
    started_at: "2026-07-31T11:00:00Z",
    finished_at: state === "processing" ? null : "2026-07-31T11:01:00Z",
    error,
  };
}

async function openSoulTab() {
  fireEvent.click(screen.getByRole("tab", { name: "灵魂" }));
  return screen.findByRole("textbox", { name: "灵魂文件内容" });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getSettings.mockResolvedValue({
    ollama_url: "http://127.0.0.1:11434",
    vision_model: "qwen-vl",
    text_model: "qwen-local",
    screenshot_enabled: false,
    screenshot_interval: 30,
    auto_start: false,
    chat_provider: "external",
    external_api_protocol: "openai",
    external_api_url: "https://api.openai.com/v1",
    external_api_model: "gpt-test",
    external_api_key_configured: false,
  });
  api.getMemory.mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]);
  api.getSoul.mockResolvedValue({
    content: originalContent,
    core_hash: "1234567890abcdef",
    updated_at: "2026-07-31T12:00:00Z",
  });
  api.getSoulRevisions.mockResolvedValue(revisions);
  api.getEvolutionStatus.mockResolvedValue(evolution("idle"));
  api.getSoulRevisionDiff.mockResolvedValue("- old context\n+ new context");
  api.saveSoul.mockImplementation(async (content: string) => ({
    content,
    core_hash: "fedcba0987654321",
    updated_at: "2026-07-31T12:10:00Z",
  }));
  api.restoreSoulRevision.mockResolvedValue({
    content: restoredContent,
    core_hash: "historic-hash",
    updated_at: "2026-07-31T12:20:00Z",
  });
  api.retryEvolution.mockResolvedValue(evolution("processing"));
  api.saveSettings.mockResolvedValue({});
  api.discoverExternalModels.mockResolvedValue({
    provider: "Moonshot AI",
    source: "api",
    models: ["kimi-k2.6", "kimi-k2.7-code", "kimi-k2.7-code-highspeed"],
    warning: null,
  });
  electronInvoke.mockResolvedValue(true);
});

describe("SettingsWindow screenshot privacy", () => {
  it("shows opt-in status and disclosure, then saves the enabled choice", async () => {
    api.saveSettings.mockResolvedValueOnce({
      ollama_url: "http://127.0.0.1:11434",
      vision_model: "qwen-vl",
      text_model: "qwen-local",
      screenshot_enabled: true,
      screenshot_interval: 30,
      auto_start: false,
      chat_provider: "external",
      external_api_protocol: "openai",
      external_api_url: "https://api.openai.com/v1",
      external_api_model: "gpt-test",
      external_api_key_configured: false,
    });
    render(<SettingsWindow />);

    const toggle = await screen.findByRole("switch", { name: "定时屏幕截图" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("已关闭（默认）")).toBeTruthy();
    expect(screen.getByText(/PNG 保存在本地用户数据目录的 data\/screenshots 文件夹/)).toBeTruthy();
    expect(screen.getByText(/本机 Ollama 视觉模型处理，不会自动上传到云端/)).toBeTruthy();
    expect(screen.getByText(/关闭后仍可使用手动截图/)).toBeTruthy();

    fireEvent.click(toggle);
    expect(screen.getByText("已开启")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "保存设置" }));

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledOnce());
    expect(api.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      screenshot_enabled: true,
      screenshot_interval: 30,
    }));
  });
});

describe("SettingsWindow soul workflow", () => {
  it("loads, fully edits, saves, refreshes, and opens the canonical soul file", async () => {
    render(<SettingsWindow />);
    const editor = await openSoulTab() as HTMLTextAreaElement;
    await waitFor(() => expect(editor.value).toBe(originalContent));
    expect(screen.getByText(/1234567890ab/)).toBeTruthy();

    fireEvent.change(editor, { target: { value: editedContent } });
    fireEvent.click(screen.getByRole("button", { name: /保存灵魂/ }));
    await waitFor(() => expect(api.saveSoul).toHaveBeenCalledWith(editedContent));
    expect(editor.value).toBe(editedContent);
    expect(api.getSoulRevisions).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: /打开文件/ }));
    await waitFor(() => expect(electronInvoke).toHaveBeenCalledWith("open-soul-file"));

    fireEvent.click(screen.getByTitle("重新读取"));
    await waitFor(() => expect(api.getSoul).toHaveBeenCalledTimes(2));
  });

  it("previews revision diffs and restores an arbitrary version only after confirmation", async () => {
    render(<SettingsWindow />);
    await openSoulTab();
    await screen.findByText(/#3 Manual soul edit/);

    fireEvent.click(screen.getAllByRole("button", { name: /差异/ })[0]);
    await waitFor(() => expect(api.getSoulRevisionDiff).toHaveBeenCalledWith(3));
    expect(screen.getByLabelText("版本 3 差异").textContent).toContain("new context");

    fireEvent.click(screen.getAllByRole("button", { name: /恢复/ })[1]);
    const dialog = screen.getByRole("alertdialog", { name: "确认恢复灵魂版本" });
    expect(dialog.textContent).toContain("#8");
    expect(api.restoreSoulRevision).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    await waitFor(() => expect(api.restoreSoulRevision).toHaveBeenCalledWith(8));
    expect((screen.getByRole("textbox", { name: "灵魂文件内容" }) as HTMLTextAreaElement).value)
      .toBe(restoredContent);
    expect(api.getSoulRevisions).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it.each([
    ["idle", false, null],
    ["processing", true, null],
    ["complete", false, null],
    ["skipped", false, null],
    ["failed", false, "model output invalid"],
  ] as const)("renders %s evolution state and retry availability", async (state, disabled, error) => {
    api.getEvolutionStatus.mockResolvedValue(evolution(state, error));
    render(<SettingsWindow />);
    await openSoulTab();

    expect(await screen.findByText(state)).toBeTruthy();
    const retry = screen.getByRole("button", { name: /手动重试/ });
    expect((retry as HTMLButtonElement).disabled).toBe(disabled);
    if (error) expect(screen.getByText(error)).toBeTruthy();
  });

  it("submits retry and keeps retry failures visible", async () => {
    const first = render(<SettingsWindow />);
    await openSoulTab();
    const retry = screen.getByRole("button", { name: /手动重试/ });
    fireEvent.click(retry);
    await waitFor(() => expect(api.retryEvolution).toHaveBeenCalledOnce());
    expect(await screen.findByText("processing")).toBeTruthy();

    first.unmount();
    api.retryEvolution.mockRejectedValueOnce(new Error("retry provider offline"));
    api.getEvolutionStatus.mockResolvedValue(evolution("idle"));
    render(<SettingsWindow />);
    await openSoulTab();
    fireEvent.click(screen.getByRole("button", { name: /手动重试/ }));
    expect(await screen.findByText("retry provider offline")).toBeTruthy();
  });

  it("surfaces load, save, open, diff, and restore failures", async () => {
    api.saveSoul.mockRejectedValueOnce(new Error("soul write denied"));
    electronInvoke.mockResolvedValueOnce(false);
    api.getSoulRevisionDiff.mockRejectedValueOnce(new Error("diff unavailable"));
    api.restoreSoulRevision.mockRejectedValueOnce(new Error("restore conflict"));
    render(<SettingsWindow />);
    const editor = await openSoulTab();
    await screen.findByText(/#3 Manual soul edit/);

    fireEvent.change(editor, { target: { value: editedContent } });
    fireEvent.click(screen.getByRole("button", { name: /保存灵魂/ }));
    expect(await screen.findByText("soul write denied")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /打开文件/ }));
    expect(await screen.findByText(/无法打开 soul\.md/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /差异/ })[0]);
    expect(await screen.findByText("diff unavailable")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /恢复/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    expect(await screen.findByText("restore conflict")).toBeTruthy();
  });

  it("shows truthful memory count and leaves destructive cleanup disabled", async () => {
    render(<SettingsWindow />);
    fireEvent.click(screen.getByRole("tab", { name: "记忆" }));

    expect(await screen.findByText(/已读取 3 条记忆事实/)).toBeTruthy();
    const cleanup = screen.getByRole("button", { name: /数据清理未启用/ });
    expect((cleanup as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/不提供整库清理操作/)).toBeTruthy();
  });
});

async function modelControls() {
  fireEvent.click(screen.getAllByRole("tab")[1]);
  let input: HTMLInputElement | null = null;
  await waitFor(() => {
    input = document.querySelector('input[type="password"]');
    expect(input).toBeTruthy();
  });
  const panel = input!.closest('[role="tabpanel"]') as HTMLElement;
  const buttons = panel!.querySelectorAll("button");
  return { input: input!, save: buttons[buttons.length - 1], panel };
}

describe("SettingsWindow external provider workflow", () => {
  it("defaults to external API, supports Claude protocol, and documents no fallback", async () => {
    render(<SettingsWindow />);
    fireEvent.click(screen.getAllByRole("tab")[1]);

    const provider = await screen.findByRole("combobox", { name: "对话提供方" }) as HTMLSelectElement;
    expect(provider.value).toBe("external");
    expect(screen.getByText(/不会静默切换到本地模型/)).toBeTruthy();

    const protocol = screen.getByRole("combobox", { name: "外部 API 协议" }) as HTMLSelectElement;
    fireEvent.change(protocol, { target: { value: "anthropic" } });
    expect((screen.getByRole("textbox", { name: "外部 API 地址" }) as HTMLInputElement).value)
      .toBe("https://api.anthropic.com");
    fireEvent.change(screen.getByLabelText("外部模型"), {
      target: { value: "claude-test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存设置" }));

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      chat_provider: "external",
      external_api_protocol: "anthropic",
      external_api_url: "https://api.anthropic.com",
      external_api_model: "claude-test",
    })));
  });

  it("switches to local Ollama and keeps text and vision models independent", async () => {
    render(<SettingsWindow />);
    fireEvent.click(screen.getAllByRole("tab")[1]);
    const provider = await screen.findByRole("combobox", { name: "对话提供方" });
    fireEvent.change(provider, { target: { value: "local" } });

    fireEvent.change(screen.getByRole("textbox", { name: "本地文本模型" }), {
      target: { value: "qwen-fast" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "本地视觉模型" }), {
      target: { value: "qwen-vision" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存设置" }));

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      chat_provider: "local",
      text_model: "qwen-fast",
      vision_model: "qwen-vision",
    })));
  });

  it("shows only configured state and never renders the stored secret", async () => {
    api.getSettings.mockResolvedValueOnce({
      ollama_url: "http://127.0.0.1:11434",
      vision_model: "qwen-vl",
      text_model: "qwen-local",
      screenshot_interval: 30,
      auto_start: false,
      chat_provider: "external",
      external_api_protocol: "openai",
      external_api_url: "https://api.openai.com/v1",
      external_api_model: "gpt-test",
      external_api_key_configured: true,
    });
    render(<SettingsWindow />);
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledOnce());
    const { input } = await modelControls();

    expect(input.value).toBe("");
    expect(input.placeholder).toContain("已配置");
    expect(document.body.textContent).not.toContain("stored-super-secret");
  });

  it("omits the key when saving unrelated settings", async () => {
    api.saveSettings.mockResolvedValueOnce({ external_api_key_configured: false });
    render(<SettingsWindow />);
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledOnce());
    const { save } = await modelControls();
    fireEvent.click(save);

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledOnce());
    expect(api.saveSettings.mock.calls[0][0]).not.toHaveProperty("external_api_key");
  });

  it("sends a replacement only after the user enters one and clears the field", async () => {
    api.saveSettings.mockResolvedValueOnce({ external_api_key_configured: true });
    render(<SettingsWindow />);
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledOnce());
    const { input, save } = await modelControls();
    fireEvent.change(input, { target: { value: "replacement-key" } });
    fireEvent.click(save);

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledOnce());
    expect(api.saveSettings.mock.calls[0][0]).toHaveProperty("external_api_key", "replacement-key");
    await waitFor(() => expect(input.value).toBe(""));
  });

  it("clears a configured key by explicitly sending an empty string", async () => {
    api.getSettings.mockResolvedValueOnce({
      ollama_url: "http://127.0.0.1:11434",
      vision_model: "qwen-vl",
      text_model: "qwen-local",
      screenshot_interval: 30,
      auto_start: false,
      chat_provider: "external",
      external_api_protocol: "openai",
      external_api_url: "https://api.openai.com/v1",
      external_api_model: "gpt-test",
      external_api_key_configured: true,
    });
    api.saveSettings.mockResolvedValueOnce({ external_api_key_configured: false });
    render(<SettingsWindow />);
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledOnce());
    const { save } = await modelControls();
    const clear = screen.getByRole("button", { name: "清除已保存密钥" });
    fireEvent.click(clear);
    fireEvent.click(save);

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledOnce());
    expect(api.saveSettings.mock.calls[0][0]).toHaveProperty("external_api_key", "");
  });

  it("detects provider models with the stored key and saves a selected model", async () => {
    api.getSettings.mockResolvedValueOnce({
      ollama_url: "http://127.0.0.1:11434",
      vision_model: "qwen-vl",
      text_model: "qwen-local",
      screenshot_enabled: false,
      screenshot_interval: 30,
      auto_start: false,
      chat_provider: "external",
      external_api_protocol: "openai",
      external_api_url: "https://api.moonshot.cn/v1",
      external_api_model: "moonshot-v1-8k",
      external_api_key_configured: true,
    });
    render(<SettingsWindow />);
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledOnce());
    fireEvent.click(screen.getAllByRole("tab")[1]);
    fireEvent.click(await screen.findByRole("button", { name: "检测模型" }));

    await screen.findByText(/已识别 Moonshot AI，发现 3 个模型/);
    expect(api.discoverExternalModels).toHaveBeenCalledWith({
      protocol: "openai",
      base_url: "https://api.moonshot.cn/v1",
    });
    const modelInput = screen.getByLabelText("外部模型") as HTMLInputElement;
    expect(modelInput.value).toBe("moonshot-v1-8k");
    fireEvent.click(screen.getByRole("button", { name: "展开模型列表" }));
    const listbox = screen.getByRole("listbox", { name: "可用模型" });
    expect(within(listbox).getAllByRole("option")).toHaveLength(3);
    expect(listbox.className).toContain("overflow-y-scroll");
    fireEvent.change(screen.getByRole("textbox", { name: "搜索模型" }), {
      target: { value: "highspeed" },
    });
    fireEvent.click(within(listbox).getByRole("option", { name: "kimi-k2.7-code-highspeed" }));
    expect(modelInput.value).toBe("kimi-k2.7-code-highspeed");
    fireEvent.click(screen.getByRole("button", { name: "保存设置" }));

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      external_api_model: "kimi-k2.7-code-highspeed",
    })));
  });

  it("uses a newly entered key for detection and shows explicit errors", async () => {
    api.discoverExternalModels.mockRejectedValueOnce(new Error("HTTP 401: invalid API key"));
    render(<SettingsWindow />);
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledOnce());
    fireEvent.click(screen.getAllByRole("tab")[1]);
    const keyInput = await screen.findByLabelText("外部 API Key");
    fireEvent.change(keyInput, { target: { value: "new-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "检测模型" }));

    await screen.findByText("HTTP 401: invalid API key");
    expect(api.discoverExternalModels).toHaveBeenCalledWith(expect.objectContaining({
      api_key: "new-secret",
    }));
  });
});
