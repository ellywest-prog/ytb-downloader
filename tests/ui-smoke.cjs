const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const assert = require('node:assert/strict');
const artifacts = path.resolve(__dirname, '../.test-artifacts');
app.setPath('userData', path.join(artifacts, 'electron-profile'));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 900, height: 800, show: false, frame: false,
    webPreferences: { preload: path.join(__dirname, 'ui-preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  try {
    await win.loadFile(path.resolve(__dirname, '../index.html'));
    await win.webContents.insertCSS('* { animation: none !important; transition: none !important; }');
    const run = (code) => win.webContents.executeJavaScript(code);
    await run(`(async () => {
      document.getElementById('urlInput').value = 'https://youtu.be/test';
      document.getElementById('btnFetch').click();
      await new Promise(resolve => setTimeout(resolve, 100));
    })()`);
    assert.equal(await run(`document.querySelectorAll('.audio-grid .format-chip').length`), 3);
    assert.match(await run(`document.getElementById('downloadLabel').textContent`), /320/);
    assert.match(await run(`document.getElementById('sourceAudio').textContent`), /OPUS.*158.*48/);
    for (const rate of [128, 192, 320]) {
      await run(`document.querySelector('[data-id="audio_${rate}"]').click(); document.getElementById('btnDownload').click()`);
      const requests = await run('window.api.testRequests()');
      assert.equal(requests.at(-1).audioQuality, `${rate}K`);
      assert.equal(await run(`document.getElementById('urlInput').disabled`), true);
      await run(`window.api.testEmit('status', 'encoding')`);
      assert.match(await run(`document.getElementById('progressTitle').textContent`), new RegExp(`${rate} kbps`));
      await run(`window.api.testEmit('progress', { phase: 'encoding', percent: 50, processedSeconds: 120, speed: 20, remainingSeconds: 6 })`);
      assert.match(await run(`document.getElementById('progressPercent').textContent`), /50/);
      assert.match(await run(`document.getElementById('progressEta').textContent`), /0:06/);
      if (rate === 320) {
        await run(`document.getElementById('progressSection').scrollIntoView({ block: 'end', behavior: 'instant' }); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
        fs.writeFileSync(path.join(artifacts, 'ui-encoding-progress.png'), (await win.webContents.capturePage()).toPNG());
      }
      await run(`window.api.testEmit('complete', 'C:\\Music')`);
      assert.match(await run(`document.getElementById('successSubtitle').textContent`), new RegExp(`${rate} kbps`));
    }
    await run(`document.getElementById('btnDownload').click(); document.getElementById('btnCancel').click(); window.api.testEmit('cancelled')`);
    assert.equal(await run(`document.getElementById('btnDownload').disabled`), false);
    assert.equal(await run(`document.getElementById('errorBanner').classList.contains('hidden')`), true);
    await run(`document.getElementById('btnDownload').click(); window.api.testEmit('error', 'Test hatası')`);
    assert.equal(await run(`document.getElementById('btnDownload').disabled`), false);
    await run(`document.getElementById('btnDismissError').click(); document.getElementById('modeVideo').click()`);
    assert.equal(await run(`document.getElementById('processSection').classList.contains('hidden')`), false);
    assert.equal(await run(`document.querySelectorAll('#formatGrid .format-chip').length`), 5);
    await run(`document.getElementById('btnDownload').click()`);
    assert.equal((await run('window.api.testRequests()')).at(-1).isAudio, false);
    await run(`window.api.testEmit('complete', 'C:\\Music'); document.getElementById('modeOriginal').click(); document.getElementById('successCard').classList.add('hidden')`);
    assert.equal(await run(`document.getElementById('originalAudioNote').classList.contains('hidden')`), false);
    assert.match(await run(`document.getElementById('originalAudioNote').textContent`), /MP3 değildir/);
    await run(`document.querySelector('.app-container').scrollTo({ top: 0, behavior: 'instant' }); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    fs.writeFileSync(path.join(artifacts, 'ui-original-audio.png'), (await win.webContents.capturePage()).toPNG());
    await run(`document.getElementById('btnDownload').click()`);
    assert.equal((await run('window.api.testRequests()')).at(-1).isOriginalAudio, true);
    await run(`window.api.testEmit('complete', 'C:\\Music')`);
    assert.match(await run(`document.getElementById('successSubtitle').textContent`), /dönüştürülmeden/);
    await run(`document.getElementById('modeAudio').click(); document.getElementById('successCard').classList.add('hidden')`);
    for (const [width, height] of [[900, 800], [750, 700]]) {
      win.setSize(width, height);
      await run(`document.querySelector('.app-container').scrollTo({ top: 0, behavior: 'instant' })`);
      await run(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      assert.equal(await run(`document.querySelector('.app-container').scrollWidth <= document.querySelector('.app-container').clientWidth`), true);
      fs.writeFileSync(path.join(artifacts, `ui-${width}.png`), (await win.webContents.capturePage()).toPNG());
      await run(`document.getElementById('btnDownload').scrollIntoView({ block: 'end', behavior: 'instant' })`);
      await run(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      assert.equal(await run(`document.getElementById('btnDownload').getBoundingClientRect().bottom <= innerHeight + 1`), true);
      fs.writeFileSync(path.join(artifacts, `ui-${width}-download.png`), (await win.webContents.capturePage()).toPNG());
    }
    await run(`document.getElementById('urlInput').value = 'https://youtu.be/changed'; document.getElementById('btnDownload').click()`);
    assert.match(await run(`document.getElementById('errorText').textContent`), /Bağlantı değişti/);
    await run(`document.getElementById('btnUpdateEngine').click(); new Promise(resolve => setTimeout(resolve, 100))`);
    assert.match(await run(`document.getElementById('engineStatus').textContent`), /Motor hazır/);
    assert.equal(await run(`document.getElementById('videoCard').classList.contains('hidden')`), true);
    assert.equal(await run(`document.getElementById('btnFetch').disabled`), false);
    await run(`document.querySelector('.app-container').scrollTo({ top: 0, behavior: 'instant' }); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    fs.writeFileSync(path.join(artifacts, 'ui-engine-update.png'), (await win.webContents.capturePage()).toPNG());
    console.log('UI PASS: bitrate selection, IPC payloads, source details, video mode, cancellation, errors, URL changes, 900/750px layouts.');
    app.exit(0);
  } catch (error) {
    console.error(error); app.exit(1);
  }
});
