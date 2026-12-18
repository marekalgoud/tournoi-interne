const { execFileSync, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function git(...args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim();
}

function parseVersion(value) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);
  if (!match) throw new Error(`Version sémantique invalide : ${value}`);
  return match.slice(1).map(Number);
}

function bumpVersion(version, messages) {
  const [major, minor, patch] = parseVersion(version);
  const breaking = messages.some(
    (message) =>
      /^[a-z][\w-]*(?:\([^\r\n)]*\))?!:/i.test(message) ||
      /^BREAKING[ -]CHANGE:\s*\S/im.test(message),
  );
  if (breaking) return `${major + 1}.0.0`;
  if (messages.some((message) => /^feat(?:\([^\r\n)]*\))?:/i.test(message))) {
    return `${major}.${minor + 1}.0`;
  }
  return `${major}.${minor}.${patch + 1}`;
}

function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function release() {
  if (git('status', '--porcelain', '--untracked-files=normal')) {
    throw new Error('Le répertoire Git doit être propre avant une livraison.');
  }
  git('var', 'GIT_AUTHOR_IDENT');
  git('var', 'GIT_COMMITTER_IDENT');

  const packagePath = path.join(root, 'package.json');
  const lockPath = path.join(root, 'package-lock.json');
  const originalPackage = fs.readFileSync(packagePath, 'utf8');
  const originalLock = fs.readFileSync(lockPath, 'utf8');
  const manifest = JSON.parse(originalPackage);
  const lock = JSON.parse(originalLock);
  parseVersion(manifest.version);
  if (lock.version !== manifest.version || lock.packages?.['']?.version !== manifest.version) {
    throw new Error('Les versions de package.json et package-lock.json ne correspondent pas.');
  }

  const tags = git('tag', '--merged', 'HEAD', '--list', 'v*')
    .split('\n')
    .filter((tag) => /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag))
    .sort((a, b) => compareVersions(a.slice(1), b.slice(1)));
  const previous = tags.at(-1);
  if (previous && previous.slice(1) !== manifest.version) {
    throw new Error(`La version du projet ne correspond pas au dernier tag livré (${previous}).`);
  }

  const messages = git('log', '--format=%B%x00', previous ? `${previous}..HEAD` : 'HEAD')
    .split('\0')
    .map((message) => message.trim())
    .filter(Boolean);
  if (!messages.length) throw new Error('Aucun nouveau commit depuis la dernière livraison.');
  const nextVersion = bumpVersion(manifest.version, messages);
  const tag = `v${nextVersion}`;
  if (git('tag', '--list', tag)) throw new Error(`Le tag ${tag} existe déjà.`);

  manifest.version = nextVersion;
  lock.version = nextVersion;
  lock.packages[''].version = nextVersion;
  let committed = false;
  let staged = false;
  try {
    fs.writeFileSync(packagePath, `${JSON.stringify(manifest, null, 2)}\n`);
    fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
    execSync('npm run build', { cwd: root, stdio: 'inherit' });
    git('add', '--', 'package.json', 'package-lock.json');
    staged = true;
    git(
      'commit',
      '-m',
      `chore(release): ${tag}\n\nCo-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`,
    );
    committed = true;
    git('tag', tag);
  } catch (error) {
    if (committed) {
      throw new Error(
        `Le commit de livraison a été créé, mais le tag ${tag} a échoué. Créez-le avec : git tag ${tag}`,
        { cause: error },
      );
    }
    if (staged) git('restore', '--staged', '--', 'package.json', 'package-lock.json');
    fs.writeFileSync(packagePath, originalPackage);
    fs.writeFileSync(lockPath, originalLock);
    throw error;
  }
  console.log(`Livraison ${tag} créée localement. Le commit et le tag ne sont pas publiés.`);
}

if (require.main === module) {
  try {
    release();
  } catch (error) {
    console.error('Échec de la livraison :', error.message);
    process.exitCode = 1;
  }
}

module.exports = { bumpVersion, compareVersions };
