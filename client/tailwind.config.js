/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Noite de Champions
        night: {
          900: '#020A2E', // fundo principal
          800: '#06133F', // fundo secundário
          700: '#0B1F5C', // cards e superfícies
          600: '#2B4690', // bordas sutis
        },
        // Destaque primário
        electric: {
          DEFAULT: '#1F6FEB',
          light: '#35D6FF',
        },
        // Título / troféu / MVP
        gold: {
          DEFAULT: '#F2C14E',
          light: '#FFE19A',
        },
        silver: '#D5DEF2',
        // Estados de segurança
        safe: '#2EE59D',
        warning: '#EAB308',
        danger: '#FF5A6A',
      },
      fontFamily: {
        display: ['Montserrat', 'system-ui', 'sans-serif'],
        sans: ['Montserrat', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 40px -8px rgba(37, 99, 235, 0.55)',
        trophy: '0 0 32px -6px rgba(245, 158, 11, 0.6)',
      },
    },
  },
  plugins: [],
};
