/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1f2328',
        paper: '#faf8f5',
        accent: '#c84b31',
        sea: '#2b547e',
      },
    },
  },
  plugins: [],
};
