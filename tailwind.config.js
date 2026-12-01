/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: {
          950: '#141514',
          900: '#1C1E1C',
          800: '#2A2D2A',
          700: '#3D413D',
          600: '#565B56',
          500: '#727872',
          400: '#95998F',
          300: '#B9BCB4',
          200: '#DBDDD7',
          100: '#EDEFEA',
          50: '#F7F8F5',
        },
        pine: {
          900: '#0B3D34',
          800: '#0F4F44',
          700: '#136255',
          600: '#177566',
          500: '#1B8878',
          400: '#3DA491',
          300: '#7BC2B4',
          100: '#DCF0EB',
          50: '#EFF8F6',
        },
        amber: {
          600: '#B5790A',
          500: '#D2920F',
          100: '#FBEACB',
          50: '#FDF5E7',
        },
        clay: {
          600: '#B14B3C',
          500: '#C65D4C',
          100: '#F7DFDA',
          50: '#FCF0EE',
        },
        violet: {
          950: '#1B1533',
          900: '#241C4D',
          800: '#2E2467',
          700: '#3B2F87',
          600: '#4B3DB0',
          500: '#5B4FE8',
          400: '#8478F0',
          300: '#ADA4F5',
          200: '#D2CCFA',
          100: '#E9E5FC',
          50: '#F5F3FE',
        },
        coral: {
          600: '#D9502E',
          500: '#F2703F',
          400: '#FF9566',
          200: '#FFCDAE',
          100: '#FFE3D2',
          50: '#FFF4ED',
        },
        canvas: '#F6F7F4',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(20, 21, 20, 0.06), 0 1px 6px -1px rgba(20, 21, 20, 0.05)',
        soft: '0 2px 8px 0 rgba(20, 40, 30, 0.04), 0 8px 24px -8px rgba(20, 40, 30, 0.08)',
        softLg: '0 12px 40px -12px rgba(20, 40, 30, 0.18)',
        btn: '0 1px 2px 0 rgba(15, 79, 68, 0.25), inset 0 1px 0 0 rgba(255, 255, 255, 0.12)',
        bar: '0 -4px 16px -4px rgba(20, 21, 20, 0.06)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-in-right': {
          '0%': { opacity: '0', transform: 'translateX(18px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'slide-in-left': {
          '0%': { opacity: '0', transform: 'translateX(-18px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'pop-in': {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 320ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in': 'fade-in 240ms ease-out both',
        'slide-in-right': 'slide-in-right 280ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'slide-in-left': 'slide-in-left 280ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'pop-in': 'pop-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
        shimmer: 'shimmer 1.4s infinite',
      },
      borderRadius: {
        card: '10px',
        xl2: '16px',
      },
    },
  },
  plugins: [],
}
