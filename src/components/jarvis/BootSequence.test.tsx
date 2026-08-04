import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { BOOT_DURATION_MS, BootSequence } from "./BootSequence";

vi.mock("../../pages/Index", () => ({
  default: () => <div data-testid="hud-ready">HUD READY</div>,
}));
vi.mock("./FloatingOrb", () => ({
  FloatingOrb: () => <div data-testid="orb-view">ORB VIEW</div>,
}));
vi.mock("./AssistantWindow", () => ({
  AssistantWindow: () => <div data-testid="chat-view">CHAT VIEW</div>,
}));
vi.mock("./SettingsWindow", () => ({
  SettingsWindow: () => <div data-testid="settings-view">SETTINGS VIEW</div>,
}));
vi.mock("./PersonaProfile", () => ({
  PersonaProfile: () => <div data-testid="persona-view">PERSONA VIEW</div>,
}));
vi.mock("./DashboardWindow", () => ({
  DashboardWindow: () => <div data-testid="dashboard-view">DASHBOARD VIEW</div>,
}));

describe("BootSequence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the complete arc-core startup composition without replay controls", () => {
    const { container } = render(<BootSequence onComplete={vi.fn()} />);

    expect(container.querySelector(".boot-sequence")).not.toBeNull();
    expect(container.querySelector(".boot-inverted-core")).not.toBeNull();
    expect(container.querySelectorAll(".boot-coil")).toHaveLength(10);
    expect(screen.getByText("J.A.R.V.I.S. ONLINE")).toBeTruthy();
    expect(screen.getByText("ASSEMBLING CORE CHASSIS")).toBeTruthy();
    expect(screen.getByText("CHARGING TOROIDAL COILS")).toBeTruthy();
    expect(screen.getByText("SYNCHRONIZING TRI-CELL")).toBeTruthy();
    expect(container.querySelector("button")).toBeNull();
  });

  it("finishes exactly at the declared 4200ms boundary", () => {
    const onComplete = vi.fn();
    render(<BootSequence onComplete={onComplete} />);

    act(() => vi.advanceTimersByTime(BOOT_DURATION_MS - 1));
    expect(onComplete).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("does not fetch data or wait for soul evolution", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const onComplete = vi.fn();
    render(<BootSequence onComplete={onComplete} />);

    act(() => vi.advanceTimersByTime(BOOT_DURATION_MS));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledOnce();
  });
});

describe("App boot routing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["orb", "orb-view"],
    ["chat", "chat-view"],
    ["settings", "settings-view"],
    ["persona", "persona-view"],
    ["dashboard", "dashboard-view"],
  ])("bypasses boot for the %s utility route", (view, marker) => {
    window.history.replaceState({}, "", `/?view=${view}`);
    const { container } = render(<App />);

    expect(screen.getByTestId(marker)).toBeTruthy();
    expect(container.querySelector(".boot-sequence")).toBeNull();
  });

  it("shows boot initially and transitions the default route to the HUD", () => {
    const { container } = render(<App />);

    expect(container.querySelector(".boot-sequence")).not.toBeNull();
    expect(screen.queryByTestId("hud-ready")).toBeNull();

    act(() => vi.advanceTimersByTime(BOOT_DURATION_MS));

    expect(container.querySelector(".boot-sequence")).toBeNull();
    expect(screen.getByTestId("hud-ready")).toBeTruthy();
  });
});
