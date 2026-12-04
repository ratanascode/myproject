/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'rgb(var(--bg) / <alpha-value>)',
        fg: 'rgb(var(--fg) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        panel: 'rgb(var(--panel) / <alpha-value>)',
        canvas: 'rgb(var(--canvas) / <alpha-value>)',
        brand: 'rgb(var(--brand) / <alpha-value>)',
        brandfg: 'rgb(var(--brand-fg) / <alpha-value>)',
        chart: 'rgb(var(--chart) / <alpha-value>)',
        chart2: 'rgb(var(--chart-2) / <alpha-value>)',
        chart3: 'rgb(var(--chart-3) / <alpha-value>)',
        soft: 'rgb(var(--soft) / <alpha-value>)',
        ok: '#16a34a', warn: '#d97706', bad: '#dc2626',
      },
      fontFamily: { sans: ['Inter', '"Kantumruy Pro"', 'system-ui', 'sans-serif'], display: ['Poppins', '"Kantumruy Pro"', 'Inter', 'sans-serif'] },
    },
  },
  plugins: [],
};
