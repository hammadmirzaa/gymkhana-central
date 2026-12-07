import type { Config } from 'tailwindcss';

// Palette taken from the club logo: crown/accents in crimson, wordmark in black and charcoal.
// Flat solid tones only - no gradients.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#141414',
        charcoal: '#222021', // the "Gujranwala" script in the logo
        crimson: { DEFAULT: '#A80000', dark: '#6B0000', bright: '#D40A0A', soft: '#FBEDED' },
        paper: '#F8F5F2',
        line: '#E5DFD9',
        muted: '#6D655F',
        ok: '#1F7A4D',
        warn: '#9A6700',
      },
      fontFamily: {
        display: ['Georgia', "'Times New Roman'", 'serif'],
        sans: ["'Segoe UI'", 'system-ui', '-apple-system', 'Roboto', 'sans-serif'],
      },
      boxShadow: { card: '0 1px 2px rgba(20,20,20,.06)' },
    },
  },
  plugins: [],
};
export default config;
