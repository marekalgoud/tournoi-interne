const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const colors = require('../theme.colors.json');
const index = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const placeholder = '__THEME_COLOR__';

if (!index.includes(placeholder)) {
  throw new Error(`Le modèle HTML doit contenir ${placeholder}.`);
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src', 'manifest.webmanifest'), 'utf8'));
manifest.background_color = colors.page;
manifest.theme_color = colors.brand;

const output = path.join(root, '.angular', 'theme');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'index.html'), index.replace(placeholder, colors.brand));
fs.writeFileSync(path.join(output, 'manifest.webmanifest'), `${JSON.stringify(manifest, null, 2)}\n`);
