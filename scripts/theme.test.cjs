const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

const resolveColor = (colors, name) => {
  const value = colors[name];
  assert.ok(value, `Couleur inconnue : ${name}`);
  const reference = /^var\(--color-([\w-]+)\)$/.exec(value);
  return reference ? resolveColor(colors, reference[1]) : value;
};

const luminance = (color) => {
  assert.match(color, /^#[\da-f]{6}$/i);
  const channels = [1, 3, 5].map((offset) => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
};

const contrast = (colors, first, second) => {
  const values = [luminance(resolveColor(colors, first)), luminance(resolveColor(colors, second))];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
};

test('les couleurs PWA et la barre du navigateur suivent le thème UnoCSS', () => {
  const colors = require('../theme.colors.json');
  const darkColors = require('../theme.colors.dark.json');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src', 'manifest.webmanifest'), 'utf8'));
  const index = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');

  assert.equal(manifest.background_color, colors.page);
  assert.equal(manifest.theme_color, colors.brand);
  assert.ok(index.includes(`<meta name="theme-color" content="${colors.brand}" media="(prefers-color-scheme: light)" />`));
  assert.ok(index.includes(`<meta name="theme-color" content="${darkColors.surface}" media="(prefers-color-scheme: dark)" />`));
});

test('la palette sombre complète la palette claire et suit la préférence système', async () => {
  const { loadConfig } = await import('@unocss/config');
  const { createGenerator } = await import('unocss');
  const colors = require('../theme.colors.json');
  const darkColors = require('../theme.colors.dark.json');
  assert.deepEqual(Object.keys(darkColors).sort(), Object.keys(colors).sort());

  const uno = await createGenerator((await loadConfig(root)).config);
  const result = await uno.generate('bg-page bg-surface bg-brand text-on-brand');
  assert.ok(result.css.includes(`:root{--color-brand:${colors.brand};`));
  assert.ok(result.css.includes(`@media (prefers-color-scheme: dark){:root{--color-brand:${darkColors.brand};`));
  assert.ok(result.css.includes(`--color-page:${darkColors.page};`));
  assert.ok(result.css.includes(`--color-on-brand:${darkColors['on-brand']};`));

  for (const [foreground, background] of [
    ['on-brand', 'brand'], ['on-brand', 'brand-hover'],
    ['surface', 'ink-800'], ['surface', 'ink-900'],
    ['ink-300', 'page'], ['ink-300', 'surface-soft'], ['ink-400', 'line'],
    ['ink-500', 'accent-pale'], ['ink-600', 'surface'],
    ['brand', 'accent-soft'], ['brand-hover', 'accent-soft'],
    ['success', 'success-soft'], ['success-muted', 'success-soft'],
    ['warning', 'warning-soft'], ['warning-strong', 'surface'],
    ['danger', 'danger-soft'], ['danger', 'surface'], ['info', 'info-soft'],
  ]) {
    const ratio = contrast(darkColors, foreground, background);
    assert.ok(ratio >= 4.5, `${foreground} sur ${background} : ${ratio.toFixed(2)}`);
  }
});

test('expose les couleurs aux utilitaires et aux propriétés CSS personnalisées', async () => {
  const { loadConfig } = await import('@unocss/config');
  const { createGenerator } = await import('unocss');
  const colors = require('../theme.colors.json');
  const uno = await createGenerator((await loadConfig(root)).config);
  const classes = [
    'bg-page',
    'text-brand',
    '[border:1px_solid_var(--color-danger)]',
    '[border:1px_solid_var(--color-input-border)]',
  ];
  const result = await uno.generate(classes.join(' '));

  for (const className of classes) assert.ok(result.matched.has(className), className);
  assert.ok(result.css.includes(`--color-page:${colors.page}`));
  assert.ok(result.css.includes(`--color-brand:${colors.brand}`));
  assert.ok(result.css.includes('var(--color-danger)'));
});

test('les espacements des templates utilisent les valeurs du thème', async () => {
  const { loadConfig } = await import('@unocss/config');
  const { createGenerator } = await import('unocss');
  const app = path.join(root, 'src', 'app');
  const files = fs.readdirSync(app, { recursive: true })
    .filter((file) => file.endsWith('.html'))
    .map((file) => path.join(app, file));
  const content = files.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
  const spacing = /^(?:(?:min|max)-\[\d+px\]:|[a-z]+:)*-?(?:m[trblxyse]?|p[trblxyse]?|gap(?:-[xy])?)-/;
  const classes = new Set(
    [...content.matchAll(/\bclass="([\s\S]*?)"/g)]
      .flatMap((match) => match[1].trim().split(/\s+/))
      .filter((className) => spacing.test(className)),
  );
  assert.doesNotMatch(content, /(?:^|[\s:"'])-?(?:m[trblxyse]?|p[trblxyse]?|gap(?:-[xy])?)-\[/m);
  assert.doesNotMatch(content, /\[(?:margin|padding|gap|row-gap|column-gap)(?:-[\w]+)?:/);
  for (const className of classes) {
    const value = className.replace(/^.*(?:^|:)-?(?:m[trblxyse]?|p[trblxyse]?|gap(?:-[xy])?)-/, '');
    assert.ok(
      value === 'auto' || value === 'layout-wide' || value === 'layout-compact'
        || (/^\d+(?:\.5)?$/.test(value)),
      `Espacement hors échelle : ${className}`,
    );
  }

  const uno = await createGenerator((await loadConfig(root)).config);
  const result = await uno.generate([...classes].join(' '));
  for (const className of classes) assert.ok(result.matched.has(className), className);
  assert.match(result.css, /--spacing:\s*0\.25rem/);
  assert.match(result.css, /--spacing-layout-wide:\s*8%/);
  assert.match(result.css, /--spacing-layout-compact:\s*4%/);
  assert.ok(result.css.includes('gap:calc(var(--spacing) * 2.5)'));
  assert.ok(result.css.includes('gap:var(--spacing-layout-wide)'));
  assert.ok(result.css.includes('gap:var(--spacing-layout-compact)'));
});

test('les couleurs utilisées dans les styles existent et leurs utilitaires sont générés', async () => {
  const { loadConfig } = await import('@unocss/config');
  const { createGenerator } = await import('unocss');
  const colors = require('../theme.colors.json');
  const app = path.join(root, 'src', 'app');
  const files = fs.readdirSync(app, { recursive: true })
    .filter((file) => file.endsWith('.html'))
    .map((file) => path.join(app, file));
  files.push(path.join(root, 'src', 'styles.css'));
  const content = files.map((file) => fs.readFileSync(file, 'utf8')).join('\n');

  for (const [, name] of content.matchAll(/var\(--color-([\w-]+)\)/g)) {
    assert.ok(Object.hasOwn(colors, name), `Couleur inconnue : ${name}`);
  }
  for (const palette of [colors, require('../theme.colors.dark.json')]) {
    for (const value of Object.values(palette)) {
      for (const [, name] of value.matchAll(/var\(--color-([\w-]+)\)/g)) {
        assert.ok(Object.hasOwn(palette, name), `Couleur inconnue : ${name}`);
      }
    }
  }

  const names = Object.keys(colors).join('|');
  const pattern = new RegExp(`(?:^|:)(?:bg|text|border|ring|fill|stroke)-(?:${names})$`);
  const classes = new Set(
    [...content.matchAll(/\bclass="([\s\S]*?)"/g)]
      .flatMap((match) => match[1].trim().split(/\s+/))
      .filter((className) => pattern.test(className)),
  );
  const uno = await createGenerator((await loadConfig(root)).config);
  const result = await uno.generate([...classes].join(' '));
  for (const className of classes) assert.ok(result.matched.has(className), className);
});

test('les bordures des champs restent visibles sur leurs fonds', () => {
  for (const palette of [require('../theme.colors.json'), require('../theme.colors.dark.json')]) {
    for (const border of ['input-border', 'brand']) {
      for (const background of ['surface', 'surface-soft']) {
        const ratio = contrast(palette, border, background);
        assert.ok(ratio >= 3, `${border} sur ${background} : ${ratio.toFixed(2)}`);
      }
    }
  }

  const app = path.join(root, 'src', 'app');
  const controls = fs.readdirSync(app, { recursive: true })
    .filter((file) => file.endsWith('.html'))
    .flatMap((file) => [...fs.readFileSync(path.join(app, file), 'utf8')
      .matchAll(/<(input|select|textarea)\b[^>]*>/gs)])
    .filter((match) => /\bbg-surface(?:-soft)?\b/.test(match[0]));
  assert.deepEqual(new Set(controls.map((match) => match[1])), new Set(['input', 'select', 'textarea']));
  for (const [tag] of controls) {
    assert.ok(tag.includes('[border:1px_solid_var(--color-input-border)]'), tag);
  }
});
