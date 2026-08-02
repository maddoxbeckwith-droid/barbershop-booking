export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1B3730',
        enamel: '#1B3730',
        steel: '#555',
        brass: '#C79B3B',
        chalk: '#EFEFE9',
        signal: '#B0433A',
        moss: '#0f4c3a',
      },
      fontFamily: {
        display: '"Bodoni Moda", serif',
        body: '"Archivo", sans-serif',
        mono: '"JetBrains Mono", monospace',
      },
    },
  },
  plugins: [],
}
