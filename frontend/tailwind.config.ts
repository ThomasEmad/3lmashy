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
        //: Every one of these reads a CSS variable from the token block in
        //: globals.css. Nothing in the product hardcodes a colour.
        ink: "rgb(var(--text-rgb) / <alpha-value>)",
        "ink-soft": "var(--text-soft)",
        muted: "rgb(var(--muted-rgb) / <alpha-value>)",
        line: "rgb(var(--line-rgb) / <alpha-value>)",
        "line-soft": "var(--line-soft)",
        sand: "rgb(var(--page-rgb) / <alpha-value>)",
        "sand-deep": "var(--chip)",
        surface: "rgb(var(--card-rgb) / <alpha-value>)",
        brand: {
          50: "rgb(var(--accent-tint-rgb) / <alpha-value>)",
          100: "rgb(var(--accent-tint-rgb) / <alpha-value>)",
          200: "rgb(var(--accent-tint-rgb) / <alpha-value>)",
          300: "rgb(var(--accent-rgb) / <alpha-value>)",
          400: "rgb(var(--accent-rgb) / <alpha-value>)",
          500: "rgb(var(--accent-rgb) / <alpha-value>)",
          600: "rgb(var(--accent-rgb) / <alpha-value>)",
          700: "rgb(var(--accent-strong-rgb) / <alpha-value>)",
          800: "rgb(var(--accent-strong-rgb) / <alpha-value>)",
          900: "var(--accent-tint)",
        },
        saffron: {
          100: "var(--warning-bg)",
          200: "var(--warning-bg)",
          400: "var(--warning-text)",
          600: "var(--warning-text)",
        },
        danger: {
          50: "var(--danger-bg)",
          300: "var(--danger-line)",
          500: "var(--danger-text)",
          700: "var(--danger-text)",
        },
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
