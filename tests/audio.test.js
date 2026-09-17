const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { buildAudioArgs, buildOriginalAudioArgs, getSourceAudio } = require('../download-options');
const { parseAudioProgress, watchAudioProgress } = require('../audio-progress');
const exec = promisify(execFile);
const root = path.resolve(__dirname, '..');
const ffmpegDir = path.join(root, 'ffmpeg');

test('invalid MP3 bitrates are rejected instead of silently falling back', () => {
  assert.throws(() => buildAudioArgs({ audioQuality: '999K' }, ffmpegDir), /MP3/);
});

test('source metadata uses selected audio and preserves unknown bitrate', () => {
  assert.deepEqual(getSourceAudio({ requested_downloads: [{ acodec: 'opus', asr: 48000, audio_channels: 2 }] }), {
    codec: 'opus', bitrate: null, sampleRate: 48000, channels: 2,
  });
  assert.equal(getSourceAudio({ acodec: 'mp4a.40.2', abr: 129.5 }).bitrate, 129.5);
  assert.equal(getSourceAudio({ acodec: 'none' }).codec, null);
});

test('bundled yt-dlp produces separate MP3 files with the requested actual bitrate', { timeout: 120000 }, async (t) => {
  const artifacts = path.join(root, '.test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const dir = fs.mkdtempSync(path.join(artifacts, 'audio test-'));
  const source = path.join(dir, 'source.flac');
  await exec(path.join(ffmpegDir, 'ffmpeg.exe'), [
    '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    'sine=frequency=1000:sample_rate=48000:duration=3', '-ac', '2', '-c:a', 'flac', source,
  ], { windowsHide: true });
  const audio = fs.readFileSync(source);
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'audio/flac', 'Content-Length': audio.length });
    res.end(audio);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/source.flac`;
  const infoPath = path.join(dir, 'source.info.json');
  fs.writeFileSync(infoPath, JSON.stringify({
    id: 'quality-test', title: 'Ses kalite testi', extractor: 'generic', extractor_key: 'Generic',
    webpage_url: url, duration: 3,
    formats: [{ format_id: 'lossless', url, ext: 'flac', vcodec: 'none', acodec: 'flac', abr: 1000, asr: 48000 }],
  }));
  for (const bitrate of [128, 192, 320]) {
    const progressPath = path.join(dir, `progress-${bitrate}.txt`);
    const args = buildAudioArgs({ url, outputPath: dir, audioQuality: `${bitrate}K`, progressPath }, ffmpegDir);
    // Replace only URL extraction with a local fixture; all production conversion options stay intact.
    args.splice(-2, 2, '--load-info-json', infoPath);
    await exec(path.join(root, 'yt-dlp.exe'), args, { windowsHide: true, timeout: 30000 });
    const filename = path.join(dir, `Ses kalite testi [quality-test] - ${bitrate}kbps.mp3`);
    const { stdout } = await exec(path.join(ffmpegDir, 'ffprobe.exe'), [
      '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,bit_rate,sample_rate,channels', '-of', 'json', filename,
    ], { windowsHide: true });
    const stream = JSON.parse(stdout).streams[0];
    assert.equal(stream.codec_name, 'mp3');
    assert.equal(Number(stream.bit_rate), bitrate * 1000);
    assert.equal(Number(stream.sample_rate), 48000);
    assert.equal(stream.channels, 2);
    const progress = parseAudioProgress(fs.readFileSync(progressPath, 'utf8'), 3);
    assert.equal(progress.phase, 'encoding');
    assert.ok(progress.processedSeconds > 2.9);
    assert.ok(progress.percent > 95);
    t.diagnostic(`${bitrate} kbps verified by ffprobe; stereo / 48 kHz`);
  }
  assert.equal(fs.readdirSync(dir).filter((name) => name.endsWith('.mp3')).length, 3);
  const originalArgs = buildOriginalAudioArgs({ url, outputPath: dir });
  originalArgs.splice(-2, 2, '--load-info-json', infoPath);
  const { stdout: originalLog } = await exec(path.join(root, 'yt-dlp.exe'), originalArgs, { windowsHide: true, timeout: 30000 });
  assert.doesNotMatch(originalLog, /ExtractAudio|Converting/);
  assert.ok(fs.readFileSync(path.join(dir, 'Ses kalite testi [quality-test] - original.flac')).equals(audio));
  t.diagnostic('Original audio verified byte-for-byte; no conversion');
});

test('conversion progress uses complete frames and computes remaining time', () => {
  const first = 'out_time=00:00:10.000000\nspeed=2.0x\nprogress=continue\n';
  const second = 'out_time=00:00:30.000000\nspeed=3.0x\nprogress=continue\n';
  const result = parseAudioProgress(first + second + 'out_time=00:00:35.000000\n', 60);
  assert.equal(result.percent, 50);
  assert.equal(result.remainingSeconds, 10);
  assert.equal(result.processedSeconds, 30);
  assert.equal(parseAudioProgress(first, 0).percent, null);
  assert.equal(parseAudioProgress('out_time=00:00:30.000000\n', 60), null);
});

test('progress watcher publishes encoder updates and cleans up on stop', async () => {
  let progress;
  const received = new Promise((resolve) => { progress = resolve; });
  const watcher = watchAudioProgress(progress, 60);
  try {
    fs.writeFileSync(watcher.filename, 'out_time=00:00:30.000000\nspeed=3.0x\nprogress=continue\n');
    const snapshot = await Promise.race([received, new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error('No encoder progress received')), 3000);
      timer.unref();
    })]);
    assert.equal(snapshot.percent, 50);
    assert.equal(snapshot.remainingSeconds, 10);
  } finally { watcher.stop(); }
  assert.equal(fs.existsSync(watcher.filename), false);
});
