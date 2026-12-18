const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { bumpVersion } = require('./release.cjs');

test('chooses the highest semantic increment from conventional commits', () => {
  assert.equal(bumpVersion('1.2.3', ['fix: correction', 'docs: précision']), '1.2.4');
  assert.equal(bumpVersion('1.2.3', ['fix: correction', 'feat(ui): ajout']), '1.3.0');
  assert.equal(bumpVersion('1.2.3', ['feat!: changement incompatible']), '2.0.0');
  assert.equal(
    bumpVersion('1.2.3', ['fix: correction\n\nBREAKING CHANGE: format modifié']),
    '2.0.0',
  );
  assert.equal(bumpVersion('1.2.3', ['docs: note\n\nfeat: exemple']), '1.2.4');
});

test('builds and tags releases, and restores versions when a build fails', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'tournoi-release-test-'));
  const run = (command, args) =>
    execFileSync(command, args, { cwd: repo, encoding: 'utf8', stdio: 'pipe' }).trim();
  const git = (...args) => run('git', args);
  const release = () =>
    spawnSync(process.execPath, [path.join(repo, 'scripts', 'release.cjs')], {
      cwd: repo,
      encoding: 'utf8',
    });
  try {
    fs.mkdirSync(path.join(repo, 'scripts'));
    fs.copyFileSync(path.join(__dirname, 'release.cjs'), path.join(repo, 'scripts', 'release.cjs'));
    fs.writeFileSync(path.join(repo, '.gitignore'), 'built-version\n');
    fs.writeFileSync(
      path.join(repo, 'package.json'),
      JSON.stringify({
        name: 'release-test',
        version: '0.0.0',
        scripts: { build: 'node build.cjs' },
      }),
    );
    fs.writeFileSync(
      path.join(repo, 'package-lock.json'),
      JSON.stringify({ version: '0.0.0', packages: { '': { version: '0.0.0' } } }),
    );
    fs.writeFileSync(
      path.join(repo, 'build.cjs'),
      "require('node:fs').writeFileSync('built-version', require('./package.json').version);\n",
    );
    git('init', '-q');
    git('config', 'user.name', 'Release Test');
    git('config', 'user.email', 'release-test@example.invalid');
    git('add', '.');
    git('commit', '-qm', 'feat: première fonctionnalité');

    let result = release();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(git('tag', '--list'), 'v0.1.0');
    assert.equal(fs.readFileSync(path.join(repo, 'built-version'), 'utf8'), '0.1.0');
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(repo, 'package-lock.json'))).version,
      '0.1.0',
    );
    assert.notEqual(release().status, 0);

    fs.writeFileSync(path.join(repo, 'change.txt'), 'correction');
    git('add', 'change.txt');
    git('commit', '-qm', 'fix: correction');
    result = release();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(git('tag', '--list', 'v0.1.1'), 'v0.1.1');
    assert.equal(fs.readFileSync(path.join(repo, 'built-version'), 'utf8'), '0.1.1');

    fs.writeFileSync(path.join(repo, 'build.cjs'), 'process.exitCode = 1;\n');
    git('add', 'build.cjs');
    git('commit', '-qm', 'feat: build en échec');
    result = release();
    assert.notEqual(result.status, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(repo, 'package.json'))).version, '0.1.1');
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(repo, 'package-lock.json'))).version,
      '0.1.1',
    );
    assert.equal(git('status', '--porcelain'), '');
    assert.equal(git('tag', '--list', 'v0.2.0'), '');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
