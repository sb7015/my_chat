import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#FAF9F5',
        panel: '#F0EEE6',
        panel2: '#E9E6DC',
        ink: '#1F1E1D',
        soft: '#6B6A63',
        line: '#DAD6C8',
        clay: '#C96442',
        claydark: '#AD5535',
      },
      fontFamily: {
        serif: ['Georgia', 'Cambria', '"Times New Roman"', 'serif'],
      },
    },
  },
  plugins: [],
};
export default config;
