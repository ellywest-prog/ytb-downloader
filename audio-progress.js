const fs = require('fs');
const os = require('os');
const path = require('path');

function parseAudioProgress(text, duration) {
  const frames = [...text.matchAll(/([\s\S]*?)^progress=(continue|end)\r?\n/gm)];
  const frame = frames.at(-1);
  if (!frame) return null;
  const fields = Object.fromEntries(frame[1].split(/\r?\n/).map((line) => {
    const index = line.indexOf('=');
    return [line.slice(0, index), line.slice(index + 1).trim()];
  }));
  const parts = (fields.out_time || '').split(':').map(Number);
  const seconds = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : NaN;
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const speed = parseFloat(fields.speed);
  const total = Number(duration) > 0 ? Number(duration) : null;
  return {
    phase: 'encoding',
    percent: total ? Math.min(99.9, seconds / total * 100) : null,
    processedSeconds: seconds,
    speed: Number.isFinite(speed) && speed > 0 ? speed : null,
    remainingSeconds: total && speed > 0 ? Math.max(0, (total - seconds) / speed) : null,
  };
}

function watchAudioProgress(onProgress, duration) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytb-audio-'));
  const filename = path.join(dir, 'progress.txt');
  let lastFrame = '';
  const poll = () => {
    try {
      // Only the last complete records are needed, even for very long recordings.
      const fd = fs.openSync(filename, 'r');
      let text;
      try {
        const size = fs.fstatSync(fd).size;
        const buffer = Buffer.alloc(Math.min(size, 8192));
        fs.readSync(fd, buffer, 0, buffer.length, Math.max(0, size - buffer.length));
        text = buffer.toString('utf8');
      } finally { fs.closeSync(fd); }
      const progress = parseAudioProgress(text, duration);
      if (progress && JSON.stringify(progress) !== lastFrame) {
        lastFrame = JSON.stringify(progress);
        onProgress(progress);
      }
    } catch { /* The encoder may not have opened its progress file yet. */ }
  };
  const timer = setInterval(poll, 500);
  timer.unref();
  return {
    filename,
    setDuration: (value) => { if (Number(value) > 0) duration = Number(value); },
    stop: () => {
      clearInterval(timer);
      poll();
      try { fs.unlinkSync(filename); } catch { /* No progress file on failed or cancelled startup. */ }
      try { fs.rmdirSync(dir); } catch { /* Keep files still held by a terminating encoder. */ }
    },
  };
}

module.exports = { parseAudioProgress, watchAudioProgress };
