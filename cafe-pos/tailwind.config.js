/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1f1a24',
        plum: { 700: '#3b1f33', 800: '#2e1828', 900: '#22111e' },
        cream: '#fbf7f2',
      },
      fontFamily: { sans: ['Inter', '"Kantumruy Pro"', 'system-ui', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgba(31,26,36,.04), 0 6px 20px rgba(31,26,36,.06)' },
    },
  },
  plugins: [],
};
