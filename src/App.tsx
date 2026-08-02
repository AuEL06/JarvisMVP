import { FloatingOrb } from "./components/jarvis/FloatingOrb";
import { AssistantWindow } from "./components/jarvis/AssistantWindow";
import { useCallback, useState } from "react";
import { SettingsWindow } from "./components/jarvis/SettingsWindow";
import { PersonaProfile } from "./components/jarvis/PersonaProfile";
import { DashboardWindow } from "./components/jarvis/DashboardWindow";
import { BootSequence } from "./components/jarvis/BootSequence";
import { electronInvoke } from "./lib/electron";
import Index from "./pages/Index";

function App() {
  const [bootComplete, setBootComplete] = useState(false);
  const finishBoot = useCallback(() => setBootComplete(true), []);
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view") || "index";

  switch (view) {
    case "orb":
      return (
        <div className="w-screen h-screen bg-transparent flex items-center justify-center overflow-hidden">
          <FloatingOrb
            status="online"
            onOpenChat={() => electronInvoke("open-chat")}
            onOpenSettings={() => electronInvoke("open-settings")}
            onTogglePause={() => electronInvoke("toggle-pause")}
            onQuit={() => electronInvoke("quit")}
          />
        </div>
      );
    case "chat":
      return <AssistantWindow onClose={() => electronInvoke("close-window")} />;
    case "settings":
      return <SettingsWindow onClose={() => electronInvoke("close-window")} />;
    case "persona":
      return <PersonaProfile onClose={() => electronInvoke("close-window")} />;
    case "dashboard":
      return <DashboardWindow onClose={() => electronInvoke("close-window")} />;
    default:
      return bootComplete ? <Index /> : <BootSequence onComplete={finishBoot} />;
  }
}

export default App
