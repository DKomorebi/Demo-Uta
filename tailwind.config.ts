import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        content: "rgb(var(--content-rgb) / <alpha-value>)",
        surface: "rgb(var(--surface-rgb) / <alpha-value>)",
        line: "rgb(var(--line-rgb) / <alpha-value>)",
        scrim: "rgb(var(--scrim-rgb) / <alpha-value>)",
        action: "rgb(var(--action-rgb) / <alpha-value>)",
        canvas: "rgb(var(--canvas-rgb) / <alpha-value>)",
        success: "rgb(var(--success-rgb) / <alpha-value>)",
        warning: "var(--warning)",
        error: "var(--error)",
        "error-soft": "var(--error-soft)",
        danger: "var(--danger)",
        "danger-hover": "var(--danger-hover)",
        "on-action": "var(--on-action)",
        "on-play": "var(--on-play)",
        "on-import": "var(--on-import)",
        "on-catalog": "var(--on-catalog)",
        "on-sync": "var(--on-sync)",
        account: "var(--dialog-account)",
        confirm: "var(--dialog-confirm)",
        picker: "rgb(var(--dialog-picker-rgb) / <alpha-value>)",
        menu: "var(--menu-bg)",
        "source-menu": "var(--source-menu-bg)",
        "progress-label": "rgb(var(--progress-label-rgb) / <alpha-value>)",
        toast: "rgb(var(--toast-rgb) / <alpha-value>)",
      },
      borderRadius: {
        lg: "var(--radius-sm)",
        xl: "var(--radius-control)",
        "2xl": "var(--radius-card)",
        "3xl": "var(--radius-dialog)",
        panel: "var(--radius-panel)",
        modal: "var(--radius-modal)",
        catalog: "var(--radius-catalog)",
        segment: "var(--radius-segment)",
        pill: "var(--radius-pill)",
      },
      zIndex: {
        lyrics: "var(--z-lyrics)",
        wallpaper: "var(--z-wallpaper)",
        progress: "var(--z-progress)",
        dock: "var(--z-dock)",
        intro: "var(--z-intro)",
        volume: "var(--z-volume)",
        feedback: "var(--z-feedback)",
        catalog: "var(--z-catalog)",
        auth: "var(--z-auth)",
        sync: "var(--z-sync)",
        toast: "var(--z-toast)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
      },
      transitionTimingFunction: {
        cinema: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
