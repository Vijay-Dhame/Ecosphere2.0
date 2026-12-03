/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  darkMode: "class",
  theme: {
    extend: {
      // ── Typography ──────────────────────────────────────────────────────
      fontFamily: {
        display: ["Fraunces", "Georgia", "serif"],
        sans: ["IBM Plex Sans", "Inter", "system-ui", "sans-serif"],
        mono: ["IBM Plex Mono", "Fira Code", "monospace"],
      },
      fontSize: {
        "2xs": ["0.625rem", { lineHeight: "0.875rem" }],
        xs: ["0.75rem", { lineHeight: "1rem" }],
        sm: ["0.8125rem", { lineHeight: "1.25rem" }],
        base: ["0.9375rem", { lineHeight: "1.5rem" }],
        lg: ["1.0625rem", { lineHeight: "1.625rem" }],
        xl: ["1.1875rem", { lineHeight: "1.75rem" }],
        "2xl": ["1.375rem", { lineHeight: "1.875rem" }],
        "3xl": ["1.75rem", { lineHeight: "2.125rem" }],
        "4xl": ["2.25rem", { lineHeight: "2.75rem" }],
        "5xl": ["3rem", { lineHeight: "3.5rem" }],
      },

      // ── Color Palette ────────────────────────────────────────────────────
      // Earth-toned, restrained — forest greens, warm off-white, charcoal, amber accent
      colors: {
        // Background tones
        canvas: {
          DEFAULT: "#F7F5F0",  // warm off-white
          50: "#FAFAF7",
          100: "#F7F5F0",
          200: "#EEE9E0",
          300: "#E2DAD0",
        },
        // Primary greens (forest / slate green)
        forest: {
          50: "#EBF1EE",
          100: "#C9DDD5",
          200: "#A0C5B8",
          300: "#74A898",
          400: "#4E9080",
          500: "#2D6A5C",
          600: "#2D4A3E",  // primary — deep forest green
          700: "#1F3530",
          800: "#152623",
          900: "#0C1917",
          950: "#081210",
        },
        // Slate (cool neutral greens)
        slate: {
          50: "#EEF1F0",
          100: "#D2DAD7",
          200: "#B4C3BE",
          300: "#8FA9A2",
          400: "#6E9089",
          500: "#547872",
          600: "#3F5E59",
          700: "#2E4642",
          800: "#1E2F2C",
          850: "#1A2825",
          900: "#141F1C",  // dark mode bg — charcoal slate
          950: "#0D1614",
        },
        // Charcoal text
        charcoal: {
          DEFAULT: "#1C2826",
          light: "#2E3D3A",
          muted: "#4A5E5A",
        },
        // Amber accent — alerts, warnings, highlights
        amber: {
          50: "#FFF8EB",
          100: "#FEEFC3",
          200: "#FDD98A",
          300: "#FBB838",
          400: "#F9A215",
          500: "#D97706",  // primary accent
          600: "#B45309",
          700: "#92400E",
          800: "#78350F",
          900: "#451A03",
        },
        // Rust (secondary alert)
        rust: {
          50: "#FFF1EE",
          100: "#FFE0D9",
          200: "#FFBDB0",
          300: "#FF8A75",
          400: "#FE6247",
          500: "#ED4326",
          600: "#C73010",
          700: "#A0260E",
          800: "#842412",
          900: "#6E2316",
        },
        // Data viz palette (earth-safe)
        viz: {
          green: "#4E9080",
          teal: "#3B7A8A",
          blue: "#2E6B9E",
          amber: "#D97706",
          orange: "#C05621",
          red: "#C73010",
          purple: "#6B4E8A",
          yellow: "#CA8A04",
        },
      },

      // ── Spacing ──────────────────────────────────────────────────────────
      spacing: {
        18: "4.5rem",
        22: "5.5rem",
        26: "6.5rem",
        72: "18rem",
        84: "21rem",
        96: "24rem",
        128: "32rem",
      },

      // ── Border Radius ────────────────────────────────────────────────────
      borderRadius: {
        "4xl": "2rem",
      },

      // ── Box Shadow ───────────────────────────────────────────────────────
      boxShadow: {
        card: "0 1px 3px 0 rgba(28,40,38,0.08), 0 1px 2px -1px rgba(28,40,38,0.06)",
        "card-md": "0 4px 6px -1px rgba(28,40,38,0.10), 0 2px 4px -2px rgba(28,40,38,0.08)",
        "card-lg": "0 10px 15px -3px rgba(28,40,38,0.12), 0 4px 6px -4px rgba(28,40,38,0.08)",
        "inner-sm": "inset 0 1px 2px rgba(28,40,38,0.06)",
      },

      // ── Animation ────────────────────────────────────────────────────────
      animation: {
        "fade-in": "fadeIn 0.2s ease-in-out",
        "slide-up": "slideUp 0.25s ease-out",
        "slide-down": "slideDown 0.25s ease-out",
        "pulse-slow": "pulse 3s cubic-bezier(0.4,0,0.6,1) infinite",
        "skeleton": "skeleton 1.8s ease-in-out infinite",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        slideUp: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        slideDown: {
          "0%": { opacity: "0", transform: "translateY(-8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        skeleton: {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" },
        },
      },

      // ── Grid ─────────────────────────────────────────────────────────────
      gridTemplateColumns: {
        "sidebar": "240px 1fr",
        "sidebar-lg": "280px 1fr",
        "dashboard": "240px 1fr 320px",
      },
    },
  },
  plugins: [
    require("@tailwindcss/forms"),
  ],
};
