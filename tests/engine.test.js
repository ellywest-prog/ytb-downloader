const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createEngine, describeEngineError } = require('../engine');

function fixture(run) {
  const artifacts = path.resolve(__dirname, '../.test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const root = fs.mkdtempSync(path.join(artifacts, 'engine-'));
  const resourcesPath = path.join(root, 'resources');
  fs.mkdirSync(resourcesPath);
  fs.writeFileSync(path.join(resourcesPath, 'yt-dlp.exe'), 'bundled engine');
  return { resourcesPath, engine: createEngine({ resourcesPath, userDataPath: root, run }) };
}

test('all engine calls explicitly select the bundled Node runtime', () => {
  const { engine, resourcesPath } = fixture();
  assert.deepEqual(engine.getRuntimeArgs(), ['--ignore-config', '--no-js-runtimes', '--js-runtimes', `node:${path.join(resourcesPath, 'runtime', 'node.exe')}`]);
});

test('verified update is activated, failed next update keeps the working copy', async () => {
  let fail = false;
  const { engine, resourcesPath } = fixture(async (file, args) => {
    if (args.includes('--update')) {
      fs.writeFileSync(file, fail ? 'incomplete' : 'verified engine');
      if (fail) throw new Error('Network unavailable');
      return { stdout: '' };
    }
    return { stdout: '2026.08.19\n' };
  });
  await engine.update();
  const active = engine.getExecutable();
  assert.notEqual(active, path.join(resourcesPath, 'yt-dlp.exe'));
  assert.equal(fs.readFileSync(active, 'utf8'), 'verified engine');
  fail = true;
  await assert.rejects(engine.update(), /Mevcut sürüm korundu/);
  assert.equal(engine.getExecutable(), active);
  assert.equal(fs.readFileSync(active, 'utf8'), 'verified engine');
  assert.equal(fs.readFileSync(path.join(resourcesPath, 'yt-dlp.exe'), 'utf8'), 'bundled engine');
});

test('invalid updated executable never replaces bundled engine', async () => {
  const { engine, resourcesPath } = fixture(async () => ({ stdout: 'invalid' }));
  await assert.rejects(engine.update(), /doğrulanamadı/);
  assert.equal(engine.getExecutable(), path.join(resourcesPath, 'yt-dlp.exe'));
});

test('403 diagnosis is distinct from an age warning and omits the warning dump', () => {
  const message = describeEngineError('WARNING: Your yt-dlp is older than 90 days\nERROR: HTTP Error 403: Forbidden');
  assert.match(message, /403/);
  assert.doesNotMatch(message, /WARNING/);
  assert.match(describeEngineError('No supported JavaScript runtime could be found'), /JavaScript/);
});
