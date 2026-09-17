const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const exec = promisify(execFile);
const bundled = require('./engine-versions.json');

function describeEngineError(output) {
  const text = String(output || 'İşlem tamamlanamadı.');
  if (/No supported JavaScript runtime|JavaScript runtime.*not found/i.test(text)) {
    return 'YouTube için gereken JavaScript ortamı bulunamadı. Uygulamayı güncel kurulum dosyasıyla yeniden kurun.';
  }
  if (/HTTP Error 403|403: Forbidden/i.test(text)) {
    return 'YouTube erişimi reddetti (403). Motoru güncelleyip video bilgisini yeniden getirin. Devam ederse video kısıtlaması veya ağ erişimi kaynaklı olabilir.';
  }
  if (/Sign in to confirm|not a bot|login required/i.test(text)) {
    return 'YouTube bu bağlantı için oturum doğrulaması istiyor. Başka bir herkese açık video ile deneyin.';
  }
  if (/older than 90 days/i.test(text) && !/ERROR:/i.test(text)) {
    return 'İndirme motoru eski. “Motoru güncelle” düğmesini kullanın.';
  }
  const error = text.split(/\r?\n/).filter((line) => /ERROR:/i.test(line)).join('\n');
  return (error || text).slice(-1200);
}

function createEngine({ resourcesPath, userDataPath, run = exec }) {
  const bundledPath = path.join(resourcesPath, 'yt-dlp.exe');
  const runtimePath = path.join(resourcesPath, 'runtime', 'node.exe');
  // A new app bundle starts with its own tested engine, rather than an older cached copy.
  const managedDir = path.join(userDataPath, 'engines', bundled.ytDlp);
  const managedPath = path.join(managedDir, 'yt-dlp.exe');
  const getExecutable = () => fs.existsSync(managedPath) ? managedPath : bundledPath;
  const getRuntimeArgs = () => [
    '--ignore-config', '--no-js-runtimes', '--js-runtimes', `node:${runtimePath}`,
  ];
  const command = (file, args, timeout = 15000) => run(file, args, { windowsHide: true, timeout, maxBuffer: 1024 * 1024 });
  async function getInfo() {
    const [engine, runtime] = await Promise.all([
      command(getExecutable(), ['--ignore-config', '--version']),
      command(runtimePath, ['--version']),
    ]);
    return { version: engine.stdout.trim(), runtime: `Node ${runtime.stdout.trim()}` };
  }
  let updating = false;
  async function update() {
    if (updating) throw new Error('Motor güncellemesi zaten devam ediyor.');
    updating = true;
    let stage;
    try {
      fs.mkdirSync(managedDir, { recursive: true });
      stage = fs.mkdtempSync(path.join(managedDir, 'update-'));
      const candidate = path.join(stage, 'yt-dlp.exe');
      fs.copyFileSync(getExecutable(), candidate);
      // yt-dlp's official updater verifies the release checksum. Only promote a working binary.
      await command(candidate, ['--ignore-config', '--socket-timeout', '20', '--update'], 120000);
      const { stdout } = await command(candidate, ['--ignore-config', '--version']);
      const version = stdout.trim();
      if (!/^\d{4}\.\d{2}\.\d{2}$/.test(version)) throw new Error('Motor sürümü doğrulanamadı.');
      fs.renameSync(candidate, managedPath);
      return { version };
    } catch (error) {
      throw new Error(`Motor güncellenemedi. Mevcut sürüm korundu. ${describeEngineError(error.stderr || error.message)}`);
    } finally {
      updating = false;
      if (stage && path.dirname(stage) === managedDir) {
        try { fs.rmSync(stage, { recursive: true, force: true }); } catch { /* A scanner may still hold the temporary file. */ }
      }
    }
  }
  return { getExecutable, getRuntimeArgs, getInfo, update };
}

module.exports = { createEngine, describeEngineError };
