/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'luxe-black': '#050505',
        'luxe-dark': '#111111',
        'luxe-gray': '#1A1A1A',
        'luxe-gold': '#D4AF37',
        'luxe-gold-muted': '#9E8327',
        'luxe-silver': '#F2F2F2',
        'luxe-accent': '#D4AF37', 
        'velour-plum': '#000000',
      },
      fontFamily: {
        sans: ['Outfit', 'Inter', 'sans-serif'],
        serif: ['Playfair Display', 'serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      backgroundImage: {
        'luxe-gradient': 'linear-gradient(145deg, #050505 0%, #111111 100%)',
        'gold-gradient': 'linear-gradient(135deg, #D4AF37 0%, #9E8327 100%)',
        'velour-gradient': 'linear-gradient(135deg, #111111 0%, #050505 100%)',
      },
      boxShadow: {
        'luxe': '0 10px 30px -10px rgba(0,0,0,0.5)',
        'luxe-gold': '0 4px 20px -5px rgba(212, 175, 55, 0.3)',
      },
    },
  },
  plugins: [],
}