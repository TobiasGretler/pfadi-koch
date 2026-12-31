import colors from 'tailwindcss/colors'
import defaultTheme from 'tailwindcss/defaultTheme'

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    fontSize: Object.fromEntries(
      Object.entries(defaultTheme.fontSize).map(([name, [size]]) => [
        name,
        [size, { lineHeight: 'var(--type-leading, 1.65)' }],
      ]),
    ),
    extend: { colors: { forest: '#214f3b', stone: colors.neutral } },
  },
  plugins: [],
}
