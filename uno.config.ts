import { defineConfig, presetWind4 } from 'unocss';
import colors from './theme.colors.json';

export default defineConfig({
  presets: [presetWind4({ preflights: { reset: false } })],
  theme: {
    colors: Object.fromEntries(
      Object.keys(colors).map((name) => [name, `var(--color-${name})`]),
    ),
  },
  preflights: [
    {
      getCSS: () =>
        `:root{${Object.entries(colors)
          .map(([name, value]) => `--color-${name}:${value};`)
          .join('')}}`,
    },
  ],
  content: {
    filesystem: ['src/**/*.{html,ts}'],
  },
});
