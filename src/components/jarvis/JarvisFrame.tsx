import type { ReactNode } from "react";
import { WindowHeader } from "./WindowHeader";
import { cn } from "../../lib/utils";

interface JarvisFrameProps {
  children: ReactNode;
  title: string;
  status?: "online" | "processing" | "paused" | "offline";
  statusText?: string;
  onClose?: () => void;
  onMinimize?: () => void;
  headerExtra?: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function JarvisFrame({
  children,
  title,
  status,
  statusText,
  onClose,
  onMinimize,
  headerExtra,
  className,
  contentClassName,
}: JarvisFrameProps) {
  return (
    <div
      className={cn(
        "glass-panel flex flex-col overflow-hidden animate-fade-in",
        className
      )}
    >
      <WindowHeader
        title={title}
        status={status}
        statusText={statusText}
        onClose={onClose}
        onMinimize={onMinimize}
        headerExtra={headerExtra}
      />
      <div className={cn("flex-1 overflow-hidden", contentClassName)}>{children}</div>
    </div>
  );
}
