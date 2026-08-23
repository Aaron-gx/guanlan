import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // 兼容旧命名
        bg: "var(--color-bg)",
        panel: "var(--color-panel)",
        brand: "var(--color-brand)",
        "brand-light": "var(--color-brand-light)",
        ink: "var(--color-ink)",
        "ink-light": "var(--color-ink-light)",
        line: "var(--color-border)",
        // 五行五色（跃渊固定色）+ 浅底
        metal: "var(--wx-metal)",
        wood: "var(--wx-wood)",
        water: "var(--wx-water)",
        fire: "var(--wx-fire)",
        earth: "var(--wx-earth)",
        "metal-bg": "var(--wx-metal-bg)",
        "wood-bg": "var(--wx-wood-bg)",
        "water-bg": "var(--wx-water-bg)",
        "fire-bg": "var(--wx-fire-bg)",
        "earth-bg": "var(--wx-earth-bg)",
        // demo 原生命名
        gold: "var(--gold)",
      },
      fontFamily: {
        display: ["var(--font-display)"],
        body: ["var(--font-body)"],
      },
    },
  },
  plugins: [],
};

export default config;
