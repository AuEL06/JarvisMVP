import { useEffect, useState } from "react";
import "./BootSequence.css";

export const BOOT_DURATION_MS = 4200;

interface BootSequenceProps {
  onComplete: () => void;
}

const coilAngles = Array.from({ length: 10 }, (_, index) => index * 36);
const holeAngles = Array.from({ length: 12 }, (_, index) => index * 30);

export function BootSequence({ onComplete }: BootSequenceProps) {
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const completionTimer = window.setTimeout(onComplete, BOOT_DURATION_MS);
    const clockTimer = window.setInterval(() => setClock(new Date()), 1000);
    return () => {
      window.clearTimeout(completionTimer);
      window.clearInterval(clockTimer);
    };
  }, [onComplete]);

  return (
    <main className="boot-sequence boot-running" aria-label="JARVIS 启动序列">
      <div className="boot-scan" />
      <div className="boot-noise" />
      <div className="boot-brand"><b>J.A.R.V.I.S.</b><span>NEURAL OS / ARC SYSTEM</span></div>
      <div className="boot-status">
        <i aria-hidden="true" /><span>SECURE CHANNEL</span>
        <time>{clock.toLocaleTimeString("zh-CN", { hour12: false })}</time>
      </div>

      <aside className="boot-readout boot-left">
        <h2>CORE ASSEMBLY</h2>
        <BootModule label="IDENTITY MATRIX" state="VERIFIED" />
        <BootModule label="MEMORY VAULT" state="MOUNTED" />
        <BootModule label="SOUL CONSTRAINTS" state="LOCKED" />
      </aside>

      <section className="boot-core-wrap" aria-label="方舟反应堆启动动画">
        <svg className="boot-core-svg" viewBox="0 0 600 600" role="img" aria-label="倒三角能量腔、透明导光仓、铜线圈与约束环">
          <defs>
            <radialGradient id="boot-metal" cx="42%" cy="34%" r="72%">
              <stop offset="0" stopColor="#d8e0e2" />
              <stop offset=".22" stopColor="#69777c" />
              <stop offset=".48" stopColor="#26343a" />
              <stop offset=".72" stopColor="#8a989d" />
              <stop offset="1" stopColor="#1a252a" />
            </radialGradient>
            <linearGradient id="boot-steel-bevel" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#eef3f4" /><stop offset=".18" stopColor="#647278" />
              <stop offset=".42" stopColor="#c6ced1" /><stop offset=".68" stopColor="#39464b" />
              <stop offset="1" stopColor="#aab5b9" />
            </linearGradient>
            <radialGradient id="boot-core-light" cx="50%" cy="48%" r="58%">
              <stop offset="0" stopColor="#e8fdff" /><stop offset=".25" stopColor="#baf4ff" />
              <stop offset=".62" stopColor="#4dd8f5" /><stop offset="1" stopColor="#11758f" />
            </radialGradient>
            <linearGradient id="boot-copper" x1="0" x2="1">
              <stop stopColor="#5b3517" /><stop offset=".48" stopColor="#d29645" />
              <stop offset="1" stopColor="#6c3f1c" />
            </linearGradient>
            <linearGradient id="boot-beam" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#d9f9ff" stopOpacity=".95" /><stop offset="1" stopColor="#39bddc" stopOpacity=".12" />
            </linearGradient>
            <linearGradient id="boot-acrylic" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#d8fbff" stopOpacity=".78" /><stop offset=".28" stopColor="#3bd8f6" stopOpacity=".48" />
              <stop offset=".62" stopColor="#0a6682" stopOpacity=".7" /><stop offset="1" stopColor="#baf5ff" stopOpacity=".32" />
            </linearGradient>
            <pattern id="boot-honeycomb" width="18" height="31" patternUnits="userSpaceOnUse">
              <path d="M9 1 17 6v10l-8 5-8-5V6Z M9 21l8 5v5H1v-5Z" fill="none" stroke="#b9f4ff" strokeWidth="1" opacity=".24" />
            </pattern>
            <filter id="boot-soft-glow" x="-100%" y="-100%" width="300%" height="300%">
              <feGaussianBlur stdDeviation="8" result="boot-blur" />
              <feMerge><feMergeNode in="boot-blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <filter id="boot-hard-glow" x="-100%" y="-100%" width="300%" height="300%">
              <feGaussianBlur stdDeviation="3" result="boot-glow-a" />
              <feGaussianBlur stdDeviation="11" result="boot-glow-b" />
              <feMerge><feMergeNode in="boot-glow-b" /><feMergeNode in="boot-glow-a" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <path id="boot-engrave-top" d="M37 300A263 263 0 0 1 563 300" />
            <path id="boot-engrave-bottom" d="M563 300A263 263 0 0 1 37 300" />
            <g id="boot-coil-unit">
              <path d="M269 54h62l16 52-19 38h-56l-19-38Z" fill="url(#boot-acrylic)" stroke="#a7eaf7" strokeWidth="3" filter="url(#boot-soft-glow)" />
              <path d="M274 61h52l10 38-14 28h-44l-14-28Z" fill="#0a1418" fillOpacity=".32" stroke="#234852" strokeWidth="2" />
              <path d="M276 70h48l12 36-15 24h-42l-15-24Z" fill="#0b1114" stroke="#1d292e" strokeWidth="4" />
              <path d="M272 79h56M270 88h60M268 97h64M270 106h60M275 115h50" stroke="url(#boot-copper)" strokeWidth="5" />
              <path d="M282 64h36l5 15h-46Z" fill="url(#boot-steel-bevel)" stroke="#d1dadd" strokeWidth="1" />
            </g>
            <g id="boot-lock-arm-unit">
              <path d="M287 133h26l9 48-13 28h-18l-13-28Z" fill="#263a42" stroke="#72919b" strokeWidth="2" />
              <path d="M293 145h14v50h-14Z" fill="#0a161b" stroke="#3bc5e5" strokeWidth="1" opacity=".8" />
            </g>
          </defs>

          <g className="boot-assembly boot-chassis">
            <circle cx="300" cy="300" r="281" fill="#080d10" stroke="#111b1f" strokeWidth="4" />
            <circle cx="300" cy="300" r="274" fill="url(#boot-metal)" stroke="#d7dfe1" strokeWidth="4" />
            <circle cx="300" cy="300" r="252" fill="#080e12" stroke="#2a363b" strokeWidth="5" />
            <circle cx="300" cy="300" r="241" fill="none" stroke="#a9b6ba" strokeWidth="3" opacity=".62" />
            <g fill="#10171a" fontSize="10" fontFamily="Consolas, monospace" letterSpacing="3">
              <text><textPath href="#boot-engrave-top" startOffset="50%" textAnchor="middle">PROOF THAT J.A.R.V.I.S. HAS A SOUL</textPath></text>
              <text opacity=".78"><textPath href="#boot-engrave-bottom" startOffset="50%" textAnchor="middle">ARC REACTOR // TRI-CELL // MARK VII</textPath></text>
            </g>
            <g fill="#071014" stroke="#7f99a2" strokeWidth="3">
              {holeAngles.map((angle) => <circle key={`hole-${angle}`} cx="300" cy="42" r="8" transform={`rotate(${angle} 300 300)`} />)}
            </g>
            <g fill="#9bc5d0" opacity=".65">
              {holeAngles.map((angle) => <circle key={`pin-${angle}`} cx="300" cy="42" r="2" transform={`rotate(${angle} 300 300)`} />)}
            </g>
          </g>

          <g className="boot-assembly boot-rotor-a" fill="none">
            <circle cx="300" cy="300" r="228" stroke="#6f8a93" strokeWidth="2" strokeDasharray="2 12" />
            <circle cx="300" cy="300" r="218" stroke="#38bddc" strokeWidth="5" strokeDasharray="44 25 7 25" opacity=".58" />
            <circle cx="300" cy="300" r="207" stroke="#b07731" strokeWidth="2" strokeDasharray="72 58" opacity=".68" />
          </g>
          <g className="boot-assembly boot-rotor-c" fill="none" filter="url(#boot-soft-glow)">
            <circle cx="300" cy="300" r="194" stroke="#69e6ff" strokeWidth="32" strokeDasharray="39 22" opacity=".28" />
            <circle cx="300" cy="300" r="194" stroke="#d8faff" strokeWidth="2" strokeDasharray="39 22" opacity=".82" />
          </g>
          <g className="boot-coils">
            {coilAngles.map((angle, index) => (
              <use key={angle} href="#boot-coil-unit" className="boot-coil" transform={angle ? `rotate(${angle} 300 300)` : undefined} style={{ animationDelay: `${1.02 + index * .08}s` }} />
            ))}
          </g>
          <g className="boot-assembly boot-rotor-b" fill="none">
            <circle cx="300" cy="300" r="168" stroke="#75909a" strokeWidth="12" strokeDasharray="15 8" opacity=".5" />
            <circle cx="300" cy="300" r="154" stroke="#2dbddd" strokeWidth="2" strokeDasharray="4 18" opacity=".65" />
            <path d="M300 135A165 165 0 0 1 465 300M300 465A165 165 0 0 1 135 300" stroke="#d09743" strokeWidth="4" opacity=".7" />
          </g>
          <g className="boot-assembly boot-rotor-a" fill="none">
            <circle cx="300" cy="300" r="143" stroke="#020507" strokeWidth="19" strokeDasharray="4 15" strokeLinecap="round" opacity=".92" />
            <circle cx="300" cy="300" r="132" stroke="#536f77" strokeWidth="3" strokeDasharray="2 8" opacity=".72" />
          </g>
          <g>
            {[0, 120, 240].map((angle) => <use key={angle} href="#boot-lock-arm-unit" className="boot-lock-arm" transform={angle ? `rotate(${angle} 300 300)` : undefined} />)}
          </g>

          <g className="boot-inverted-core">
            <g className="boot-triangle-frame">
              <circle cx="300" cy="300" r="127" fill="#081218" stroke="#536f79" strokeWidth="5" />
              <circle cx="300" cy="300" r="116" fill="none" stroke="#253d46" strokeWidth="3" strokeDasharray="3 9" />
              <path d="M300 185 408 369H192Z" fill="#071117" stroke="#8daab2" strokeWidth="16" strokeLinejoin="round" />
              <path d="M300 199 394 361H206Z" fill="none" stroke="#45cbe8" strokeWidth="3" strokeLinejoin="round" opacity=".8" />
              <g fill="#0c1b21" stroke="#90abb3" strokeWidth="3">
                <circle cx="300" cy="191" r="10" /><circle cx="401" cy="366" r="10" /><circle cx="199" cy="366" r="10" />
              </g>
            </g>
            <g className="boot-triangle-core" filter="url(#boot-hard-glow)">
              <path d="M300 218 372 343H228Z" fill="url(#boot-core-light)" stroke="#e1fbff" strokeWidth="7" strokeLinejoin="round" />
              <path d="M300 236 356 333H244Z" fill="url(#boot-honeycomb)" stroke="#d9faff" strokeWidth="2" strokeLinejoin="round" />
              <path d="M300 255 340 324H260Z" fill="#dffaff" opacity=".72" />
            </g>
            <g fill="none" filter="url(#boot-soft-glow)">
              <path className="boot-energy-track" d="M300 185 408 369 192 369Z" stroke="#72e8ff" strokeWidth="4" />
              <path className="boot-energy-track" d="M300 202 392 359 208 359Z" stroke="#bdf6ff" strokeWidth="2" />
              <path className="boot-energy-ray" d="M300 218V136M372 343l71 41M228 343l-71 41" stroke="url(#boot-beam)" strokeWidth="5" />
            </g>
          </g>
          <g className="boot-assembly boot-rotor-c" fill="none">
            <circle cx="300" cy="300" r="104" stroke="#9feafa" strokeWidth="2" strokeDasharray="33 20" opacity=".72" />
            <circle cx="300" cy="300" r="96" stroke="#d3a04c" strokeWidth="1" strokeDasharray="8 30" opacity=".75" />
          </g>
          <g className="boot-assembly boot-calibration" fill="#9cecff">
            <circle className="boot-spark" cx="300" cy="135" r="3" />
            <circle className="boot-spark" cx="443" cy="384" r="3" />
            <circle className="boot-spark" cx="157" cy="384" r="3" />
          </g>
        </svg>
        <div className="boot-reactor-label"><b>ARC REACTOR // TRI-CELL</b>MAGNETIC CONFINEMENT ASSEMBLY</div>
      </section>

      <aside className="boot-readout boot-right">
        <h2>MAGNETIC FIELD</h2>
        <BootModule label="CONTAINMENT RING" state="SYNCED" />
        <BootModule label="SHELL BRIDGE" state="LINKED" />
        <BootModule label="NEURAL CHANNEL" state="OPEN" />
      </aside>

      <div className="boot-phase" aria-live="polite">
        <span>ASSEMBLING CORE CHASSIS</span><span>CHARGING TOROIDAL COILS</span><span>SYNCHRONIZING TRI-CELL</span>
      </div>
      <section className="boot-online"><h1>J.A.R.V.I.S. ONLINE</h1><p>GOOD EVENING, SIR.</p></section>
      <div className="boot-progress"><i /></div>
    </main>
  );
}

function BootModule({ label, state }: { label: string; state: string }) {
  return <div className="boot-module"><span>{label}</span><b>{state}</b><i /></div>;
}
