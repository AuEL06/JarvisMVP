import { cn } from "../../lib/utils";

interface StatusIndicatorProps {
  status: "online" | "processing" | "paused" | "offline";
  size?: "sm" | "md" | "lg";
  pulse?: boolean;
}

const statusColors = {
  online: "bg-jarvis-success shadow-[0_0_8px_rgba(34,197,94,0.6)]",
  processing: "bg-jarvis-warning shadow-[0_0_8px_rgba(234,179,8,0.6)]",
  paused: "bg-jarvis-danger shadow-[0_0_8px_rgba(239,68,68,0.6)]",
  offline: "bg-jarvis-muted",
};

export function StatusIndicator({ status, size = "md", pulse = true }: StatusIndicatorProps) {
  const sizeClasses = {
    sm: "w-1.5 h-1.5",
    md: "w-2 h-2",
    lg: "w-3 h-3",
  };

  return (
    <span
      className={cn(
        "inline-block rounded-full",
        sizeClasses[size],
        statusColors[status],
        pulse && status !== "offline" && "animate-pulse"
      )}
    />
  );
}
