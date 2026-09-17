const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const root = path.resolve(__dirname, '..');
const ffmpeg = path.join(root, 'ffmpeg', 'ffmpeg.exe');
const dir = fs.mkdtempSync(path.join(root, '.test-artifacts', 'benchmark-'));
const source = path.join(dir, 'source.webm');
execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'anoisesrc=color=pink:seed=42:duration=120:sample_rate=48000', '-ac', '2', '-c:a', 'libopus', '-b:a', '160k', source], { windowsHide: true });
const results = [];
for (const level of [0, 2]) {
  const start = performance.now();
  execFileSync(ffmpeg, ['-v', 'error', '-i', source, '-c:a', 'libmp3lame', '-b:a', '320k', '-compression_level', String(level), path.join(dir, `level-${level}.mp3`)], { windowsHide: true });
  results.push({ level, seconds: Number(((performance.now() - start) / 1000).toFixed(2)) });
}
console.log(JSON.stringify({ duration: 120, results, speedup: Number((results[0].seconds / results[1].seconds).toFixed(2)) }, null, 2));
