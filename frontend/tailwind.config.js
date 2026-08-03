/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // `ink` and `enamel` are the same deep green on purpose: `ink`
        // reads as "text/dark surface", `enamel` as "the brand colour".
        // Both are used across the app; keep them in step.
        ink: '#1B3730',
        enamel: '#1B3730',
        steel: '#555555',
        brass: '#C79B3B',
        chalk: '#EFEFE9',
        signal: '#B0433A',
        moss: '#0F4C3A',
      },
      fontFamily: {
        // FIXED: index.css sets `@apply font-sans` on <body>, but only
        // display/body/mono were defined here. `font-sans` therefore
        // resolved to Tailwind's default stack and Archivo never loaded
        // anywhere — the whole site rendered in system UI while the
        // Google Fonts link sat there unused.
        sans: ['Archivo', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['"Bodoni Moda"', 'Georgia', 'serif'],
        display: ['"Bodoni Moda"', 'Georgia', 'serif'],
        body: ['Archivo', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      // Named so the intent is obvious at the call site.
      screens: {
        xs: '375px',   // iPhone SE / mini
        // sm 640, md 768 (tablet), lg 1024 (laptop) are Tailwind defaults
      },
    },
  },
  plugins: [],
};
