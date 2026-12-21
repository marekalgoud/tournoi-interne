const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, execSync } = require('node:child_process');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('les commandes npm génèrent le thème sur le shell courant', () => {
  for (const hook of ['preng', 'prestart', 'prebuild', 'prewatch', 'pretest']) {
    execSync(`npm run ${hook}`, { cwd: root, stdio: 'pipe' });
  }
});

test('génère les couleurs PWA à partir du thème UnoCSS', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'generate-theme.cjs')]);
  const colors = require('../theme.colors.json');
  const output = path.join(root, '.angular', 'theme');
  const manifest = JSON.parse(fs.readFileSync(path.join(output, 'manifest.webmanifest'), 'utf8'));
  const index = fs.readFileSync(path.join(output, 'index.html'), 'utf8');

  assert.equal(manifest.background_color, colors.page);
  assert.equal(manifest.theme_color, colors.brand);
  assert.ok(index.includes(`<meta name="theme-color" content="${colors.brand}" />`));
  assert.ok(!index.includes('__THEME_COLOR__'));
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
  for (const value of Object.values(colors)) {
    for (const [, name] of value.matchAll(/var\(--color-([\w-]+)\)/g)) {
      assert.ok(Object.hasOwn(colors, name), `Couleur inconnue : ${name}`);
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
  const colors = require('../theme.colors.json');
  const resolve = (name) => {
    const value = colors[name];
    assert.ok(value, `Couleur inconnue : ${name}`);
    const reference = /^var\(--color-([\w-]+)\)$/.exec(value);
    return reference ? resolve(reference[1]) : value;
  };
  const luminance = (color) => {
    assert.match(color, /^#[\da-f]{6}$/i);
    const channels = [1, 3, 5].map((offset) => {
      const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };

  for (const border of ['input-border', 'brand']) {
    for (const background of ['surface', 'surface-soft']) {
      const values = [luminance(resolve(border)), luminance(resolve(background))];
      const contrast = (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
      assert.ok(contrast >= 3, `${border} sur ${background} : ${contrast.toFixed(2)}`);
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
