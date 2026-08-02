/// <reference types="vite/client" />

interface ElectronAPI {
  invoke: (payload: { action: string; data?: unknown }) => Promise<unknown>;
  onAction: (callback: (data: { action: string; data?: unknown }) => void) => void;
  removeActionListener: () => void;
}

declare global {
  interface Window {
    jarvisElectron?: ElectronAPI;
  }
}

export {};
