import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { electronInvoke, isElectron } from "../../lib/electron";

interface FloatingOrbProps {
  status?: "online" | "processing" | "paused";
  onOpenChat?: () => void;
  onOpenSettings?: () => void;
  onTogglePause?: () => void;
  onQuit?: () => void;
}

const DRAG_THRESHOLD = 4;

export function FloatingOrb({
  status = "online",
  onOpenChat,
  onOpenSettings,
}: FloatingOrbProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef<{
    pointerId: number;
    mouseX: number;
    mouseY: number;
    winX: number;
    winY: number;
  } | null>(null);
  const hasDragged = useRef(false);
  const lastMoveTime = useRef(0);

  const statusColors = {
    online: "shadow-[0_0_20px_rgba(0,212,255,0.45)] border-jarvis-primary/60",
    processing: "shadow-[0_0_20px_rgba(234,179,8,0.45)] border-jarvis-warning/60",
    paused: "shadow-[0_0_20px_rgba(239,68,68,0.45)] border-jarvis-danger/60",
  };

  useEffect(() => {
    document.documentElement.classList.add("orb-document");
    document.body.classList.add("orb-document");
    return () => {
      document.documentElement.classList.remove("orb-document");
      document.body.classList.remove("orb-document");
    };
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
    hasDragged.current = false;
    dragStart.current = {
      pointerId: event.pointerId,
      mouseX: event.screenX,
      mouseY: event.screenY,
      winX: window.screenX,
      winY: window.screenY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.screenX - start.mouseX;
    const dy = event.screenY - start.mouseY;
    if (Math.hypot(dx, dy) >= DRAG_THRESHOLD) hasDragged.current = true;

    if (hasDragged.current && isElectron()) {
      const now = performance.now();
      if (now - lastMoveTime.current >= 16) {
        lastMoveTime.current = now;
        void electronInvoke("move-orb", {
          x: Math.round(start.winX + dx),
          y: Math.round(start.winY + dy),
        });
      }
    }
  };

  const finishDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (hasDragged.current && isElectron()) {
      const finalPosition = {
        x: Math.round(start.winX + event.screenX - start.mouseX),
        y: Math.round(start.winY + event.screenY - start.mouseY),
      };
      void electronInvoke("move-orb", finalPosition)
        .then(() => electronInvoke("end-orb-drag"));
    }
    setIsDragging(false);
    dragStart.current = null;
  };

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (hasDragged.current) return;
    if (onOpenChat) onOpenChat();
    else void electronInvoke("open-chat");
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (isElectron()) void electronInvoke("open-orb-menu");
    else onOpenSettings?.();
  };

  return (
    <button
      type="button"
      aria-label="打开 Jarvis"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={cn(
        "floating-orb-root relative w-[72px] h-[72px] rounded-full flex items-center justify-center select-none",
        "focus:outline-none bg-transparent",
        status === "online" && "animate-orb-pulse",
        statusColors[status],
        isHovered ? "scale-110" : "scale-100",
        isDragging ? "cursor-grabbing" : "cursor-grab",
      )}
      style={{ margin: "8px", touchAction: "none", transition: "transform 0.2s ease-out" }}
    >
      <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(0,212,255,0.22),rgba(0,212,255,0.06)_50%,transparent_70%)] border border-white/10 pointer-events-none" />
      <svg
        viewBox="0 0 24 24"
        className={cn(
          "w-7 h-7 relative z-10 drop-shadow-[0_0_8px_rgba(0,212,255,0.7)] transition-transform duration-200",
          isHovered && "scale-110",
        )}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" className="text-jarvis-primary/80" />
        <path d="M8 16V8l8 8V8" className="text-jarvis-foreground" />
      </svg>
      <span
        className={cn(
          "absolute bottom-[10px] right-[10px] w-2.5 h-2.5 rounded-full border-2 border-jarvis-bg",
          status === "online" && "bg-jarvis-success",
          status === "processing" && "bg-jarvis-warning",
          status === "paused" && "bg-jarvis-danger",
        )}
      />
    </button>
  );
}
