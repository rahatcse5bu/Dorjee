import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Bangla inside monospace text uses the app's Bangla font, not a system fallback.
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", '"Courier New"', "var(--font-bengali)", "monospace"],
      },
      colors: {
        ink: "#162032",
        paper: "#fdf8f1",
        brass: "#b08242",
        teal: "#177e89",
        coral: "#d05c44",
      },
    },
  },
  plugins: [],
};

export default config;
