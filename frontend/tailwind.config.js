// Tailwind can only apply an opacity such as bg-muted/50 when the colour takes <alpha-value>
const token = (name) => `color-mix(in oklab, var(${name}) calc(<alpha-value> * 100%), transparent)`

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    './pages/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    './app/**/*.{js,jsx}',
    './src/**/*.{js,jsx}',
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)"],
        serif: ["var(--font-serif)"],
        mono: ["var(--font-mono)"],
      },
      colors: {
        border: token("--border"),
        input: token("--input"),
        ring: token("--ring"),
        background: token("--background"),
        foreground: token("--foreground"),
        primary: {
          DEFAULT: token("--primary"),
          foreground: token("--primary-foreground"),
        },
        secondary: {
          DEFAULT: token("--secondary"),
          foreground: token("--secondary-foreground"),
        },
        destructive: {
          DEFAULT: token("--destructive"),
          foreground: token("--destructive-foreground"),
        },
        muted: {
          DEFAULT: token("--muted"),
          foreground: token("--muted-foreground"),
        },
        accent: {
          DEFAULT: token("--accent"),
          foreground: token("--accent-foreground"),
        },
        popover: {
          DEFAULT: token("--popover"),
          foreground: token("--popover-foreground"),
        },
        card: {
          DEFAULT: token("--card"),
          foreground: token("--card-foreground"),
        },
        chart: {
          "1": token("--chart-1"),
          "2": token("--chart-2"),
          "3": token("--chart-3"),
          "4": token("--chart-4"),
          "5": token("--chart-5"),
        },
        sidebar: {
          DEFAULT: token("--sidebar"),
          foreground: token("--sidebar-foreground"),
          primary: token("--sidebar-primary"),
          "primary-foreground": token("--sidebar-primary-foreground"),
          accent: token("--sidebar-accent"),
          "accent-foreground": token("--sidebar-accent-foreground"),
          border: token("--sidebar-border"),
          ring: token("--sidebar-ring"),
        },
        status: {
          online: token("--status-online"),
          "online-fg": token("--status-online-fg"),
          warning: token("--status-warning"),
          "warning-fg": token("--status-warning-fg"),
          critical: token("--status-critical"),
          "critical-fg": token("--status-critical-fg"),
          stale: token("--status-stale"),
          "stale-fg": token("--status-stale-fg"),
          unknown: token("--status-unknown"),
          "unknown-fg": token("--status-unknown-fg"),
        },
        surface: {
          sunken: token("--surface-sunken"),
          elevated: token("--surface-elevated"),
        },
        make: {
          1: token("--make-1"),
          2: token("--make-2"),
          3: token("--make-3"),
          4: token("--make-4"),
          neutral: token("--make-neutral"),
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
}
