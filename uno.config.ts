import { defineConfig, presetWind4 } from 'unocss';

export default defineConfig({
  presets: [presetWind4({ preflights: { reset: false } })],
  theme: {
    colors: {
      brand: '#1689a2',
    },
  },
  content: {
    filesystem: ['src/**/*.{html,ts}'],
  },
});
