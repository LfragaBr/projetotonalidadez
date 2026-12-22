import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        tonalidadez: {
          950: "#080b14",
          900: "#101625",
          800: "#192338",
          700: "#273653",
          500: "#8b7cff",
          400: "#aa9fff",
          accent: "#65e6c4"
        }
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"]
      },
      animation: {
        "pulse-soft": "pulse 2.8s ease-in-out infinite"
      }
    }
  },
  plugins: []
};
export default config;
