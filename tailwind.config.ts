import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: "hsl(var(--card))",
        "card-foreground": "hsl(var(--card-foreground))",
        popover: "hsl(var(--popover))",
        "popover-foreground": "hsl(var(--popover-foreground))",
        primary: "hsl(var(--primary))",
        "primary-foreground": "hsl(var(--primary-foreground))",
        secondary: "hsl(var(--secondary))",
        "secondary-foreground": "hsl(var(--secondary-foreground))",
        muted: "hsl(var(--muted))",
        "muted-foreground": "hsl(var(--muted-foreground))",
        accent: "hsl(var(--accent))",
        "accent-foreground": "hsl(var(--accent-foreground))",
        destructive: "hsl(var(--destructive))",
        "destructive-foreground": "hsl(var(--destructive-foreground))",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        jarvis: {
          bg: "#0B0F19",
          surface: "rgba(255, 255, 255, 0.06)",
          foreground: "#F0F4F8",
          muted: "#94A3B8",
          primary: "#00D4FF",
          orange: "#FF6B35",
          success: "#22C55E",
          warning: "#EAB308",
          danger: "#EF4444",
          border: "rgba(0, 212, 255, 0.15)",
        },
      },
      fontFamily: {
        sans: [
          "Segoe UI Variable",
          "Microsoft YaHei UI",
          "PingFang SC",
          "system-ui",
          "sans-serif",
        ],
        mono: ["ui-monospace", "Consolas", "monospace"],
      },
      borderRadius: {
        lg: "12px",
        md: "8px",
        sm: "4px",
      },
      boxShadow: {
        glow: "0 0 20px rgba(0, 212, 255, 0.3)",
        "glow-sm": "0 0 10px rgba(0, 212, 255, 0.2)",
        glass: "0 8px 32px rgba(0, 0, 0, 0.4)",
      },
      keyframes: {
        "orb-pulse": {
          "0%, 100%": { boxShadow: "0 0 20px rgba(0, 212, 255, 0.4)" },
          "50%": { boxShadow: "0 0 40px rgba(0, 212, 255, 0.7)" },
        },
        "scan-line": {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(100%)" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "scale(0.95)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        float: {
          "0%, 100%": { opacity: "0.35", transform: "translateY(0) translateX(0)" },
          "50%": { opacity: "0.75", transform: "translateY(-24px) translateX(8px)" },
        },
        "core-pulse": {
          "0%, 100%": { filter: "brightness(0.7)", transform: "scale(0.96)" },
          "50%": { filter: "brightness(1.15)", transform: "scale(1.04)" },
        },
        "core-spin": {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "hud-sweep": {
          "0%": { transform: "translateY(-100%)", opacity: "0" },
          "10%": { opacity: "0.6" },
          "90%": { opacity: "0.6" },
          "100%": { transform: "translateY(100vh)", opacity: "0" },
        },
        "panel-in-left": {
          "0%": { opacity: "0", transform: "translateX(-28px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "panel-in-right": {
          "0%": { opacity: "0", transform: "translateX(28px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "panel-in-up": {
          "0%": { opacity: "0", transform: "translateY(24px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "type-cursor": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0" },
        },
      },
      animation: {
        "orb-pulse": "orb-pulse 3s ease-in-out infinite",
        "scan-line": "scan-line 2s linear infinite",
        "fade-in": "fade-in 0.2s ease-out",
        float: "float 10s ease-in-out infinite",
        "core-pulse": "core-pulse 3.5s ease-in-out infinite",
        "core-spin": "core-spin 24s linear infinite",
        "hud-sweep": "hud-sweep 6.5s linear forwards",
        "panel-in-left": "panel-in-left 0.6s ease-out both",
        "panel-in-right": "panel-in-right 0.6s ease-out both",
        "panel-in-up": "panel-in-up 0.6s ease-out both",
        "type-cursor": "type-cursor 1s step-end infinite",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
