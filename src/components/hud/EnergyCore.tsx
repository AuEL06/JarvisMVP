import { useEffect, useRef } from "react";

type JarvisStatus = "ONLINE" | "THINKING..." | "ANALYZING..." | "LISTENING";

interface EnergyCoreProps {
  status: JarvisStatus;
  isSpeaking?: boolean;
  onClick?: () => void;
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  radius: number,
  alpha: number,
  lineWidth = 1
) {
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(132, 200, 221, ${alpha})`;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawCoreFrame(
  ctx: CanvasRenderingContext2D,
  size: number,
  time: number,
  busy: boolean
) {
  const scale = size / 620;
  const pulse = 0.88 + Math.sin(time * (busy ? 4 : 1.8)) * 0.12;

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(scale, scale);

  const haze = ctx.createRadialGradient(0, 0, 20, 0, 0, 310);
  haze.addColorStop(0, `rgba(210, 243, 255, ${0.21 * pulse})`);
  haze.addColorStop(0.42, "rgba(60, 137, 161, 0.11)");
  haze.addColorStop(1, "rgba(5, 18, 24, 0)");
  ctx.fillStyle = haze;
  ctx.fillRect(-340, -340, 680, 680);

  ctx.save();
  ctx.rotate(time * 0.025);
  drawRing(ctx, 270, 0.22);
  for (let index = 0; index < 72; index += 1) {
    const angle = (index / 72) * Math.PI * 2;
    const major = index % 6 === 0;
    const inner = major ? 254 : 262;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    ctx.lineTo(Math.cos(angle) * 270, Math.sin(angle) * 270);
    ctx.strokeStyle = major
      ? "rgba(199, 225, 234, 0.45)"
      : "rgba(74, 145, 165, 0.22)";
    ctx.lineWidth = major ? 2 : 1;
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.rotate(-time * 0.04);
  ctx.setLineDash([2, 7]);
  drawRing(ctx, 236, 0.16);
  drawRing(ctx, 208, 0.12);
  ctx.setLineDash([]);
  ctx.restore();

  drawRing(ctx, 202, 0.29, 3);
  drawRing(ctx, 190, 0.18);
  drawRing(ctx, 150, 0.28, 3);
  drawRing(ctx, 138, 0.13);

  ctx.save();
  ctx.rotate(time * (busy ? 0.35 : 0.09));
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    const spread = 0.10;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle - spread) * 77, Math.sin(angle - spread) * 77);
    ctx.lineTo(Math.cos(angle - spread * 0.7) * 116, Math.sin(angle - spread * 0.7) * 116);
    ctx.lineTo(Math.cos(angle + spread * 0.7) * 116, Math.sin(angle + spread * 0.7) * 116);
    ctx.lineTo(Math.cos(angle + spread) * 77, Math.sin(angle + spread) * 77);
    ctx.closePath();
    ctx.fillStyle = `rgba(137, 201, 220, ${0.28 + 0.11 * pulse})`;
    ctx.fill();
    ctx.strokeStyle = "rgba(196, 231, 241, 0.24)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();

  for (let index = 0; index < 14; index += 1) {
    const angle = (index / 14) * Math.PI * 2 + time * 0.012;
    const radius = 118 + (index % 3) * 12;
    const dot = index % 4 === 0 ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * radius, Math.sin(angle) * radius, dot, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(219, 241, 246, ${0.45 + 0.25 * pulse})`;
    ctx.fill();
  }

  for (let index = 0; index < 9; index += 1) {
    const angle = (index / 9) * Math.PI * 2 - time * 0.018;
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = "rgba(220, 151, 47, 0.34)";
    ctx.fillRect(222, -1, index % 3 === 0 ? 15 : 8, 2);
    ctx.restore();
  }

  const coreGlow = ctx.createRadialGradient(0, 0, 0, 0, 0, 88);
  coreGlow.addColorStop(0, `rgba(255, 255, 255, ${0.95 * pulse})`);
  coreGlow.addColorStop(0.16, "rgba(229, 247, 252, 0.8)");
  coreGlow.addColorStop(0.5, "rgba(121, 188, 207, 0.28)");
  coreGlow.addColorStop(1, "rgba(61, 139, 161, 0)");
  ctx.fillStyle = coreGlow;
  ctx.fillRect(-100, -100, 200, 200);

  drawRing(ctx, 67, 0.76, 2);
  drawRing(ctx, 53, 0.42, 2);
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255, 255, 255, ${0.88 + 0.12 * pulse})`;
  ctx.shadowColor = "rgba(224, 247, 255, 0.95)";
  ctx.shadowBlur = 28;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.restore();
}

function MiniGauge({
  className,
  label,
  value,
  amber = false,
}: {
  className: string;
  label: string;
  value: string;
  amber?: boolean;
}) {
  const radius = 20;

  return (
    <div className={`core-gauge ${className} ${amber ? "amber" : ""}`}>
      <span>{label}</span>
      <div>
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <circle className="gauge-track" cx="24" cy="24" r={radius} />
          <circle
            className="gauge-value"
            cx="24"
            cy="24"
            r={radius}
          />
        </svg>
        <b>{value}</b>
      </div>
    </div>
  );
}

export function EnergyCore({ status, isSpeaking = false, onClick }: EnergyCoreProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const busy = isSpeaking || status !== "ONLINE";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let frame = 0;
    let width = 720;
    let lastDraw = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(320, Math.round(rect.width));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = width * dpr;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const animate = (now: number) => {
      if (now - lastDraw >= 1000 / 60) {
        drawCoreFrame(context, width, now / 1000, busy);
        lastDraw = now;
      }
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [busy]);

  const stateText = status === "ONLINE" ? "SYSTEM ONLINE" : status.replace("...", "");
  const neuralState = status === "ONLINE" ? "READY" : "ACTIVE";
  const coreState = busy ? "BUSY" : "READY";
  const activityState = busy ? "ACTIVE" : "IDLE";
  const signalState = status === "ONLINE" ? "ONLINE" : "LINK";

  return (
    <div className={`energy-core ${busy ? "busy" : ""}`}>
      <MiniGauge className="gauge-synapses" label="NEURAL" value={neuralState} />
      <MiniGauge className="gauge-temp" label="CORE STATE" value={coreState} amber={busy} />
      <MiniGauge className="gauge-activity" label="ACTIVITY" value={activityState} />
      <MiniGauge className="gauge-signal" label="SIGNAL" value={signalState} />

      <button type="button" className="reactor-trigger" onClick={onClick} aria-label="截取屏幕并分析">
        <canvas ref={canvasRef} />
      </button>

      <div className="reactor-label" aria-hidden="true">
        <strong>J.A.R.V.I.S.</strong>
        <span>ARC REACTOR // MARK IV</span>
        <small>{`link.state = ${status === "ONLINE" ? "online" : "active"};`}</small>
      </div>

      <div className="core-state">{stateText}</div>
      <div className="core-code" aria-hidden="true">{`> neural.targeting_system.lock();`}</div>
    </div>
  );
}
