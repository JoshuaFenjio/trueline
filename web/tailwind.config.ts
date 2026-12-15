import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#FAFAF7",
        "bg-alt": "#F3F2EE",
        ink: {
          // CSS variables, so bands and tinted cards can raise contrast locally.
          DEFAULT: "var(--ink)", // warm near-black — primary text
          muted: "var(--ink-muted)", // secondary
          faint: "var(--ink-faint)", // tertiary
        },
        accent: "#0F766E", // deep teal — structural
        ember: "var(--ember)", // below market (semantic)
        mint: "var(--mint)", // above market / verified (semantic, data only)
        sea: { 50: "var(--sea-50)", 100: "var(--sea-100)", 600: "var(--sea-600)", 800: "var(--sea-800)" },
        stone: { 50: "var(--stone-50)", 100: "var(--stone-100)", 400: "var(--stone-400)", 700: "var(--stone-700)" },
        leaf: { 50: "var(--leaf-50)", 100: "var(--leaf-100)", 600: "var(--leaf-600)", 800: "var(--leaf-800)" },
        brand: {
          // legacy brand aliases now resolve to the single teal accent
          1: "#0F766E",
          2: "#0F766E",
          3: "#0F766E",
          ring: "#0F766E",
        },
      },
      fontFamily: {
        sans: ["var(--font-schibsted)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        card: "12px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(16,24,40,.06)",
        "card-hover": "0 4px 12px rgba(16,24,40,.08)",
        glow: "0 4px 12px rgba(16,24,40,.08)", // legacy alias -> soft shadow
        marker: "0 1px 4px rgba(94,108,255,.5)",
      },
    },
  },
  plugins: [],
};

export default config;
