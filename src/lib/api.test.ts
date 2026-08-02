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
});
