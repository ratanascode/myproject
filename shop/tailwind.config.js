/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', '"Kantumruy Pro"', 'system-ui', 'sans-serif'] },
      colors: { brand: { DEFAULT: '#0f766e', dark: '#115e59', soft: '#ccfbf1' }, tg: '#229ED9' },
    },
  },
  plugins: [],
};
