import { beforeEach, describe, expect, it, vi } from "vitest";

const getElectronApiToken = vi.hoisted(() => vi.fn());

vi.mock("./electron", () => ({ getElectronApiToken }));

describe("authenticated renderer API", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    getElectronApiToken.mockResolvedValue("renderer-launch-token");
  });

  it("injects the launch token while preserving request headers and caches it", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: "ok" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { getPersona, sendChat } = await import("./api");

    await sendChat("hello");
    await getPersona();

    expect(getElectronApiToken).toHaveBeenCalledOnce();
    const chatHeaders = fetchMock.mock.calls[0][1].headers as Headers;
    expect(chatHeaders.get("Content-Type")).toBe("application/json");
    expect(chatHeaders.get("X-Jarvis-Token")).toBe("renderer-launch-token");
    const personaHeaders = fetchMock.mock.calls[1][1].headers as Headers;
    expect(personaHeaders.get("X-Jarvis-Token")).toBe("renderer-launch-token");
  });

  it("parses fragmented NDJSON chat events and exposes deltas immediately", async () => {
    const encoder = new TextEncoder();
    const chunks = [
      encoder.encode('{"type":"start","provider":"external","protocol":"openai","model":"gpt-test"}\n{"type":"del'),
      encoder.encode('ta","content":"Hel"}\n{"type":"delta","content":"lo"}\n{"type":"done"}\n'),
    ];
    const read = vi.fn()
      .mockResolvedValueOnce({ value: chunks[0], done: false })
      .mockResolvedValueOnce({ value: chunks[1], done: false })
      .mockResolvedValueOnce({ value: undefined, done: true });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      body: { getReader: () => ({ read }) },
    });
    vi.stubGlobal("fetch", fetchMock);
    const { sendChatStream } = await import("./api");
    const deltas: string[] = [];
    const starts: unknown[] = [];

    await sendChatStream("hello", {
      onStart: (metadata) => starts.push(metadata),
      onDelta: (content) => deltas.push(content),
    });

    expect(deltas).toEqual(["Hel", "lo"]);
    expect(starts).toEqual([{ provider: "external", protocol: "openai", model: "gpt-test" }]);
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get("X-Jarvis-Token")).toBe("renderer-launch-token");
  });

  it("surfaces an explicit provider error event", async () => {
    const encoder = new TextEncoder();
    const read = vi.fn()
      .mockResolvedValueOnce({
        value: encoder.encode('{"type":"start","provider":"external","protocol":"anthropic","model":"claude-test"}\n{"type":"error","message":"quota exceeded"}\n'),
        done: false,
      })
      .mockResolvedValueOnce({ value: undefined, done: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      body: { getReader: () => ({ read }) },
    }));
    const { sendChatStream } = await import("./api");

    await expect(sendChatStream("hello", { onDelta: vi.fn() })).rejects.toThrow("quota exceeded");
  });

  it("discovers models without exposing a stored key in the request", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        provider: "Moonshot AI",
        source: "api",
        models: ["kimi-k2.6", "kimi-k2.7-code"],
        warning: null,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { discoverExternalModels } = await import("./api");

    const result = await discoverExternalModels({
      protocol: "openai",
      base_url: "https://api.moonshot.cn/v1",
    });

    expect(result.models).toEqual(["kimi-k2.6", "kimi-k2.7-code"]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      protocol: "openai",
      base_url: "https://api.moonshot.cn/v1",
    });
    expect((fetchMock.mock.calls[0][1].headers as Headers).get("X-Jarvis-Token"))
      .toBe("renderer-launch-token");
  });
});
