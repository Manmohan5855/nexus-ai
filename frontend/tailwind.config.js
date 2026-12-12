/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        nexus: {
          bg: '#050816',
          secondary: '#0B1120',
          card: '#111827',
          cyan: '#00D4FF',
          violet: '#8B5CF6',
          emerald: '#10B981',
          text: '#F8FAFC',
          muted: '#94A3B8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Space Grotesk', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 30px rgba(0, 212, 255, 0.18)',
        'glow-violet': '0 0 30px rgba(139, 92, 246, 0.22)',
      },
    },
  },
  plugins: [],
};
