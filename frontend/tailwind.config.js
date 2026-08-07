/** @type {import('tailwindcss').Config} */

/**
 * DESIGN SYSTEM — leather, brass, hot towels
 *
 * This is unmistakably a barbershop brand, not a generic booking SaaS.
 * The reference points are the shop itself: worn leather chairs, a
 * brass-fitted back bar, the pole turning in the window. Old-world
 * craft, executed with a modern hand — not a themed skin bolted onto
 * a template.
 *
 * Colour roles:
 *   ink      warm near-black   body text, dark surfaces (header, footer)
 *   brass    antique gold      the ONE call to action per view — buttons,
 *                               prices, figures worth noticing. A shop
 *                               fitting, not a neon accent.
 *   cream    warm parchment    page background — aged paper, not stark
 *                               white. Cards sit on cream-light.
 *   steel    warm taupe grey   secondary text, hairlines — straight-razor
 *                               steel, not cold corporate grey.
 *   oxblood  deep leather red  errors and destructive actions — the
 *                               colour of a worn leather chair, not a
 *                               traffic-light red.
 *   success  bottle green      confirmations — classic barbershop
 *                               signage green.
 *
 * ink-600/700/800/900 give the hero/footer gradients somewhere to go
 * and a lighter step for hover states on dark surfaces.
 */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#1C1712',
          600: '#2F281F',
          700: '#130F0C',
          800: '#0D0A08',
          900: '#080605',
        },
        steel: {
          DEFAULT: '#6B6055',
          light: '#A89C8C',
        },
        brass: {
          DEFAULT: '#B8863C',
          light: '#D4A855',
          dark: '#8A6428',
          soft: '#F3E6C8',
        },
        cream: {
          DEFAULT: '#F3ECDC',
          light: '#FAF6EC',
        },
        oxblood: {
          DEFAULT: '#8C2F26',
          light: '#F5E3E0',
        },
        success: '#2F6B4A',
      },
      fontFamily: {
        // A characterful serif for headlines — real presence, ink-trap
        // weight at bold sizes — paired with a clean grotesk for body
        // and UI so the product stays legible and quick to scan. Mono
        // for anything tabular: prices, times, phone numbers.
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        body: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Fraunces', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      // One radius family — a little more square than a generic app,
      // closer to a brass plate or a leather tag than a rounded card.
      borderRadius: {
        lg: '8px',
        xl: '12px',
        '2xl': '18px',
      },
      /**
       * Shadows are tinted with ink rather than pure black — a black
       * shadow over warm parchment looks like dirt; a tinted one reads
       * as depth.
       */
      boxShadow: {
        card: '0 1px 2px rgba(28,23,18,0.06), 0 2px 8px rgba(28,23,18,0.06)',
        'card-hover': '0 2px 4px rgba(28,23,18,0.08), 0 8px 24px rgba(28,23,18,0.12)',
        lift: '0 12px 32px rgba(28,23,18,0.18)',
        inset: 'inset 0 1px 2px rgba(28,23,18,0.07)',
      },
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
