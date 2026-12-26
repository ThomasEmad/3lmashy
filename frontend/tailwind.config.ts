import type { Config } from "tailwindcss";

/**
 * The design system, in one place.
 *
 * Teal and cream are the brand and stay the brand; what changes here is that
 * every size, radius and shadow now comes from a scale instead of being picked
 * per screen. A screen that needs a new value should extend a rung, not invent
 * one.
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Text, from the darkest ink to a quiet label.
        ink: "#0F1B19",
        "ink-soft": "#394744",
        muted: "#6B7A75",
        line: "#E6DFD1",
        "line-soft": "#F0EBE1",
        // Two surfaces only: the page (cream) and the card (white).
        sand: "#FAF6EE",
        "sand-deep": "#F3ECDF",
        surface: "#FFFFFF",
        brand: {
          50: "#EAF5F2",
          100: "#D2EAE4",
          200: "#AFD9CF",
          300: "#8AC6B8",
          400: "#4E9F90",
          500: "#12786A",
          600: "#0E6B5B",
          700: "#0A5748",
          800: "#08443A",
          900: "#06322A",
        },
        saffron: { 100: "#FBF0D6", 200: "#F5DFA8", 400: "#DFAE45", 600: "#A97812" },
        danger: { 50: "#FDF1EF", 300: "#E9A79C", 500: "#C4462F", 700: "#93291A" },
      },
      fontFamily: {
        display: ["var(--font-display)", "Noto Kufi Arabic", "system-ui", "sans-serif"],
        sans: ["var(--font-body)", "IBM Plex Sans Arabic", "system-ui", "sans-serif"],
      },
      //: Seven steps, each with its own line height. Arabic needs more air than
      //: Latin, so every line height here is deliberately loose.
      fontSize: {
        "2xs": ["10px", { lineHeight: "15px", letterSpacing: "0" }],
        xs: ["11px", { lineHeight: "17px", letterSpacing: "0" }],
        sm: ["13px", { lineHeight: "20px", letterSpacing: "0" }],
        base: ["15px", { lineHeight: "24px", letterSpacing: "0" }],
        lg: ["17px", { lineHeight: "27px", letterSpacing: "0" }],
        xl: ["20px", { lineHeight: "30px", letterSpacing: "-0.01em" }],
        "2xl": ["24px", { lineHeight: "34px", letterSpacing: "-0.015em" }],
        "3xl": ["30px", { lineHeight: "40px", letterSpacing: "-0.02em" }],
      },
      //: One spacing unit: 4px. Screens use 4, 8, 12, 16, 24, 32 and nothing in
      //: between, so two cards side by side cannot disagree by two pixels.
      spacing: { 18: "4.5rem", 22: "5.5rem" },
      borderRadius: {
        sm: "8px",
        DEFAULT: "12px",
        md: "14px",
        lg: "16px",
        xl: "18px",
        "2xl": "22px",
        "3xl": "28px",
      },
      boxShadow: {
        //: Two shadows in the whole product: one for a card at rest, one for
        //: something that floats above the page.
        card: "0 1px 2px rgba(15,27,25,0.05), 0 6px 18px -12px rgba(15,27,25,0.20)",
        lift: "0 2px 6px rgba(15,27,25,0.07), 0 20px 44px -24px rgba(15,27,25,0.32)",
        ring: "0 0 0 3px rgba(18,120,106,0.22)",
      },
    },
  },
  plugins: [],
};
export default config;
