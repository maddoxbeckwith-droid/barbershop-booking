/** @type {import('tailwindcss').Config} */

/**
 * DESIGN SYSTEM
 *
 * Four colours, three faces, one radius, one shadow scale. Every choice
 * below is deliberate; the point is that nothing on any screen is
 * picked ad hoc.
 *
 * Colour roles — this is the part that keeps it from looking templated:
 *   ink     deep green   surfaces you want to feel solid: hero, footer,
 *                        sidebar, and all body text
 *   brass   warm gold    money, ratings, and the ONE action you want
 *                        clicked. Used sparingly — a page with brass
 *                        everywhere has no call to action at all
 *   chalk   warm off-white  page background. Not #FFF: pure white next
 *                        to a deep green reads cold and cheap
 *   signal  muted red    errors and destructive actions only. Never
 *                        decorative
 *   steel   grey         secondary text, hairlines
 *
 * ink-700/800/900 are new — the hero gradient needs somewhere to go,
 * and hover states on dark surfaces need a step darker.
 */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#1B3730',
          600: '#24483F',
          700: '#152B25',
          800: '#0F211C',
          900: '#0A1712',
        },
        // Same value as ink, different intent: "the brand colour"
        // rather than "a dark surface". Kept because every screen
        // already uses both names.
        enamel: '#1B3730',
        steel: {
          DEFAULT: '#555555',
          light: '#8A8A85',
        },
        brass: {
          DEFAULT: '#C79B3B',
          light: '#D9AB48',
          dark: '#A87F28',
        },
        chalk: {
          DEFAULT: '#EFEFE9',
          light: '#F7F7F3',
        },
        signal: {
          DEFAULT: '#B0433A',
          light: '#FBEEED',
        },
        moss: '#0F4C3A',
        success: '#2E7D5B',
      },
      fontFamily: {
        sans: ['Archivo', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['"Bodoni Moda"', 'Georgia', 'serif'],
        display: ['"Bodoni Moda"', 'Georgia', 'serif'],
        body: ['Archivo', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      // 8px everywhere. One radius is a design decision; three is a mess.
      borderRadius: {
        lg: '8px',
        xl: '12px',
        '2xl': '16px',
      },
      /**
       * Shadows are tinted with the ink green rather than black. A pure
       * black shadow over a warm off-white background looks like dirt;
       * a tinted one reads as depth. This is the single cheapest thing
       * that separates "polished" from "bootstrap default".
       */
      boxShadow: {
        card: '0 1px 2px rgba(27,55,48,0.05), 0 2px 8px rgba(27,55,48,0.05)',
        'card-hover': '0 2px 4px rgba(27,55,48,0.07), 0 8px 24px rgba(27,55,48,0.10)',
        lift: '0 12px 32px rgba(27,55,48,0.14)',
        inset: 'inset 0 1px 2px rgba(27,55,48,0.06)',
      },
      // 16px base unit. These are the multiples the layouts actually use.
      spacing: {
        section: '4rem',      // 64px  — gap between page sections
        'section-lg': '6rem', // 96px  — same, desktop
      },
      screens: {
        xs: '375px',   // iPhone SE / mini — the narrowest we support
        // sm 640 / md 768 (tablet) / lg 1024 (laptop) are Tailwind's
      },
      transitionDuration: {
        DEFAULT: '200ms',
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
      },
      animation: {
        'fade-up': 'fade-up 240ms ease-out',
        'fade-in': 'fade-in 240ms ease-out',
      },
    },
  },
  plugins: [],
};
