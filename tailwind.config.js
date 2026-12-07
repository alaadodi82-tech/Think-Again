/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        ink: {
          bg: 'rgb(var(--ta-bg) / <alpha-value>)',
          bg2: 'rgb(var(--ta-bg2) / <alpha-value>)',
          card: 'rgb(var(--ta-card) / <alpha-value>)',
          card2: 'rgb(var(--ta-card2) / <alpha-value>)',
          panel: 'rgb(var(--ta-panel) / <alpha-value>)',
          violet: '#7652C8',
          lavender: '#B69AEF',
          light: '#C4A5FF',
          text: 'rgb(var(--ta-text) / <alpha-value>)',
          body: 'rgb(var(--ta-body) / <alpha-value>)',
          muted: 'rgb(var(--ta-muted) / <alpha-value>)',
        },
        light: {
          bg: '#F6F3FB',
          bg2: '#F9F7FD',
          card: '#FFFFFF',
          card2: '#F2ECFA',
          panel: '#EBE2F8',
          border: '#DCD2EC',
          heading: '#1F1537',
          text: '#352A52',
          muted: '#605480',
        },
        primary: {
          50: '#F3EFFB',
          100: '#E4DBF5',
          200: '#C9B8EC',
          300: '#B69AEF',
          400: '#9F7BE0',
          500: '#7652C8',
          600: '#6443AE',
          700: '#52358C',
          800: '#3D2768',
          900: '#2B1B49',
        },
        success: { 300: '#7BE2B0', 400: '#4CC98D', 500: '#2FAF74', 600: '#1F8A5A' },
        warning: { 300: '#FFCE7A', 400: '#F5B04C', 500: '#E09233' },
        error: { 300: '#F58FA0', 400: '#E85D75', 500: '#D84058' },
      },
      boxShadow: {
        card: 'var(--ta-card-shadow)',
        panel: 'var(--ta-panel-shadow)',
        glow: 'var(--ta-glow-shadow)',
        soft: '0 1px 3px rgba(36,26,62,0.10)',
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        float: {
          '0%,100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        pulseGlow: {
          '0%,100%': { boxShadow: '0 0 18px rgba(118,82,200,0.35)' },
          '50%': { boxShadow: '0 0 34px rgba(118,82,200,0.7)' },
        },
      },
      animation: {
        fadeUp: 'fadeUp .45s ease both',
        float: 'float 6s ease-in-out infinite',
        pulseGlow: 'pulseGlow 3s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
