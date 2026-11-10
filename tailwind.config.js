/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        yume: {
          bg: '#191919',
          surface: '#222222',
          surfaceSecondary: '#292929',
          border: '#333333',
          text: '#F2F2F2',
          muted: '#A0A0A0',
          accent: '#FF5F1F',
          accentHover: '#e65115',
        }
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      borderRadius: {
        'cinematic': '15px',
        'cinematic-lg': '18px',
      },
      boxShadow: {
        'subtle': '0 4px 20px -2px rgba(0, 0, 0, 0.45)',
        'nav': '0 -10px 25px -5px rgba(0, 0, 0, 0.5)',
      },
      aspectRatio: {
        'cinematic': '16 / 9',
      }
    },
  },
  plugins: [],
}
