/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Rajdhani", "Chakra Petch", "system-ui", "sans-serif"],
        display: ["Rajdhani", "Chakra Petch", "sans-serif"],
        clean: ["Plus Jakarta Sans", "Inter", "system-ui", "sans-serif"],
        mono: ["Share Tech Mono", "JetBrains Mono", "ui-monospace", "monospace"],
      },
      colors: {
        hud: {
          bg: "#050607",
          panel: "#0A0C0E",
          border: "#23272E",
          ink: "#F4F6F8",
          muted: "#7E8691",
          amber: "#FF9F1C",
          gold: "#FFB703",
          orange: "#FF6B00",
          red: "#FF3B30",
          cyan: "#38BDF8",
          green: "#34D399",
        },
      },
    },
  },
  plugins: [],
};
