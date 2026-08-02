interface ElectronAPI {
  getApiToken: () => Promise<string>;
  invoke: (payload: { action: string; data?: unknown }) => Promise<unknown>;
  send: (payload: { action: string; data?: unknown }) => void;
  onAction: (callback: (data: { action: string; data?: unknown }) => void) => void;
  removeActionListener: () => void;
  onMessage: (callback: (data: { type: string; [key: string]: unknown }) => void) => void;
  removeMessageListener: () => void;
}

declare global {
  interface Window {
    jarvisElectron?: ElectronAPI;
  }
}

export const isElectron = () => {
  return typeof window !== 'undefined' && !!window.jarvisElectron;
};

export const electronInvoke = async (action: string, data?: unknown) => {
  if (!isElectron()) {
    console.warn('Electron API not available');
    return null;
  }
  return window.jarvisElectron!.invoke({ action, data });
};

export const getElectronApiToken = async () => {
  if (!isElectron()) return null;
  return window.jarvisElectron!.getApiToken();
};

export const electronSend = (action: string, data?: unknown) => {
  if (!isElectron()) {
    console.warn('Electron API not available');
    return;
  }
  window.jarvisElectron!.send({ action, data });
};

export const onElectronAction = (callback: (data: { action: string; data?: unknown }) => void) => {
  if (!isElectron()) return;
  window.jarvisElectron!.onAction(callback);
};

export const removeElectronActionListener = () => {
  if (!isElectron()) return;
  window.jarvisElectron!.removeActionListener();
};

export const onElectronMessage = (callback: (data: { type: string; [key: string]: unknown }) => void) => {
  if (!isElectron()) return;
  window.jarvisElectron!.onMessage(callback);
};

export const removeElectronMessageListener = () => {
  if (!isElectron()) return;
  window.jarvisElectron!.removeMessageListener();
};
