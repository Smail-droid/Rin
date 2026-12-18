/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "../packages/ui/src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: ['selector', '[data-color-mode="dark"]'],
  theme: {
    extend: {
      colors: {
        'theme': 'rgb(var(--theme-rgb) / <alpha-value>)',
        'theme-hover': 'rgb(var(--theme-hover-rgb) / <alpha-value>)',
        'theme-active': 'rgb(var(--theme-active-rgb) / <alpha-value>)',
        'theme-secondary': 'rgb(var(--theme-secondary-rgb) / <alpha-value>)',
        'canvas': 'rgb(var(--rin-canvas-rgb) / <alpha-value>)',
        'surface': 'rgb(var(--rin-surface-rgb) / <alpha-value>)',
        'elevated': 'rgb(var(--rin-elevated-rgb) / <alpha-value>)',
        'sidebar': 'rgb(var(--rin-sidebar-rgb) / <alpha-value>)',
        'ink': 'rgb(var(--rin-ink-rgb) / <alpha-value>)',
        'ink-muted': 'rgb(var(--rin-ink-muted-rgb) / <alpha-value>)',
        'hairline': 'rgb(var(--rin-hairline-rgb) / <alpha-value>)',
        'code-bg': 'rgb(var(--rin-code-bg-rgb) / <alpha-value>)',
        'code-ink': 'rgb(var(--rin-code-ink-rgb) / <alpha-value>)',
        'background': {
          'light': '#f5f6f8',
          'dark': '#16181d',
        },
        'dark': "#21242c"
      },
      transitionProperty: {
        'height': 'height',
        'width': 'width',
        'spacing': 'margin, padding',
      }
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}
