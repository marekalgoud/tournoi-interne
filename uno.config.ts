import { defineConfig, presetWind4 } from 'unocss';
import colors from './theme.colors.json';
import darkColors from './theme.colors.dark.json';

const colorVariables = (palette: Record<string, string>) =>
  Object.entries(palette)
    .map(([name, value]) => `--color-${name}:${value};`)
    .join('');

export default defineConfig({
  presets: [presetWind4({ preflights: { reset: false } })],
  theme: {
    spacing: {
      DEFAULT: '0.25rem',
      'layout-wide': '8%',
      'layout-compact': '4%',
    },
    colors: Object.fromEntries(
      Object.keys(colors).map((name) => [name, `var(--color-${name})`]),
    ),
  },
  preflights: [
    {
      getCSS: () =>
        `:root{${colorVariables(colors)}}@media (prefers-color-scheme: dark){:root{${colorVariables(darkColors)}}}`,
    },
  ],
  content: {
    filesystem: ['src/**/*.{html,ts}'],
  },
});
