import { useMemo } from "react";

export function JarvisBackground() {
  const particles = useMemo(
    () =>
      Array.from({ length: 24 }).map(() => ({
        size: Math.random() * 2 + 1,
        left: Math.random() * 100,
        top: Math.random() * 100,
        duration: Math.random() * 10 + 12,
        delay: Math.random() * 6,
      })),
    []
  );

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
      <div className="jarvis-grid absolute inset-0" />
      <div className="absolute inset-0 bg-radial-vignette" />
      {particles.map((p, i) => (
        <div
          key={i}
          className="absolute rounded-full bg-jarvis-primary/40 shadow-glow-sm animate-float"
          style={{
            width: p.size,
            height: p.size,
            left: `${p.left}%`,
            top: `${p.top}%`,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
      <div className="scanline-overlay" />
      <div className="absolute inset-4 border border-jarvis-border/10 rounded-xl pointer-events-none" />
      <div className="corner-bracket tl" />
      <div className="corner-bracket tr" />
      <div className="corner-bracket bl" />
      <div className="corner-bracket br" />
    </div>
  );
}
