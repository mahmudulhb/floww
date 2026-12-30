import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F7F8F5',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#17211B',
          soft: '#69736C',
          faint: '#98A199',
        },
        brand: {
          50: '#EAF5EE',
          100: '#D8EDDF',
          200: '#B4DEC4',
          300: '#86C8A2',
          400: '#55AC7D',
          500: '#218653',
          600: '#1B6F44',
          700: '#175937',
          800: '#13432B',
          900: '#0E2F1F',
        },
        amber: {
          50: '#FDF6E7',
          100: '#FBEACB',
          500: '#B97D0C',
          600: '#9A6708',
          700: '#7C5206',
        },
        danger: {
          50: '#FDECEC',
          100: '#FBD5D5',
          500: '#C03A3A',
          600: '#A32E2E',
          700: '#852424',
        },
        info: {
          50: '#E9F1FA',
          100: '#D4E4F4',
          500: '#31629B',
          600: '#285080',
        },
        line: '#E6EAE6',
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'Noto Sans',
          'sans-serif',
        ],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      boxShadow: {
        soft: '0 1px 2px 0 rgb(23 33 27 / 0.05), 0 1px 3px 0 rgb(23 33 27 / 0.06)',
        raised: '0 4px 16px -2px rgb(23 33 27 / 0.12), 0 2px 4px -1px rgb(23 33 27 / 0.06)',
        pop: '0 12px 32px -8px rgb(23 33 27 / 0.22), 0 4px 8px -2px rgb(23 33 27 / 0.08)',
      },
      borderRadius: {
        xl: '0.75rem',
        '2xl': '1rem',
      },
      keyframes: {
        'overlay-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'panel-in': {
          from: { opacity: '0', transform: 'translateY(6px) scale(0.985)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'shimmer': {
          from: { backgroundPosition: '200% 0' },
          to: { backgroundPosition: '-200% 0' },
        },
        'item-in': {
          from: { opacity: '0', transform: 'translateX(8px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
      },
      animation: {
        'overlay-in': 'overlay-in 150ms ease-out',
        'panel-in': 'panel-in 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        'item-in': 'item-in 220ms ease-out both',
        shimmer: 'shimmer 1.6s linear infinite',
      },
    },
  },
  plugins: [],
};

export default config;
