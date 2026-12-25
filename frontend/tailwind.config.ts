import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#101B1A",
        "ink-soft": "#3A4744",
        muted: "#6B7773",
        line: "#E5DFD3",
        sand: "#F8F4EC",
        surface: "#FFFFFF",
        brand: {
          50: "#E9F4F1",
          100: "#CFE7E1",
          300: "#8CC4B7",
          500: "#12786A",
          600: "#0E6B5B",
          700: "#0B5749",
          900: "#083B32",
        },
        saffron: { 100: "#FCEFD2", 400: "#E8B33C", 600: "#C08A1B" },
      },
      fontFamily: {
        display: ["var(--font-display)", "Noto Kufi Arabic", "system-ui", "sans-serif"],
        sans: ["var(--font-body)", "IBM Plex Sans Arabic", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(16,27,26,0.04), 0 8px 24px -12px rgba(16,27,26,0.18)",
        lift: "0 2px 4px rgba(16,27,26,0.06), 0 18px 40px -20px rgba(16,27,26,0.28)",
      },
      borderRadius: { xl2: "1.25rem" },
    },
  },
  plugins: [],
};
export default config;
