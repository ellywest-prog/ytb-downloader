const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');

function harness() {
  const handlers = {};
  const processes = [];
  const messages = [];
  const electron = {
    app: { isPackaged: false, whenReady: () => ({ then() {} }), on() {}, getPath: () => __dirname },
    ipcMain: { on: (name, fn) => { handlers[name] = fn; }, handle() {} },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8'), {
    __dirname: path.resolve(__dirname, '..'), process,
    require: (name) => {
      if (name === 'electron') return electron;
      if (name === './download-options') return require('../download-options');
      if (name === './audio-progress') return { watchAudioProgress: () => ({ filename: 'progress.txt', stop() {}, setDuration() {} }) };
      if (name === './engine') return {
        createEngine: () => ({ getExecutable: () => 'yt-dlp.exe', getRuntimeArgs: () => ['--js-runtimes', 'node:runtime/node.exe'] }),
        describeEngineError: require('../engine').describeEngineError,
      };
      if (name === 'child_process') return { spawn: () => {
        const proc = new EventEmitter();
        proc.stdout = new PassThrough(); proc.stderr = new PassThrough();
        proc.kill = () => {};
        processes.push(proc);
        return proc;
      } };
      return require(name);
    },
  });
  const start = () => handlers['start-download']({ sender: {
    isDestroyed: () => false, send: (channel, data) => messages.push({ channel, data }),
  } }, { url: 'https://youtu.be/test', outputPath: __dirname, isAudio: true, audioQuality: '320K' });
  return { handlers, processes, messages, start };
}

test('cancellation emits no error and a new download can start after close', () => {
  const h = harness(); h.start();
  h.handlers['cancel-download']();
  h.processes[0].emit('close', 1);
  assert.deepEqual(h.messages.map((m) => m.channel), ['download-cancelled']);
  h.start();
  assert.equal(h.processes.length, 2);
  h.processes[1].emit('close', 0);
  assert.equal(h.messages.at(-1).channel, 'download-complete');
});

test('chunked progress is parsed and errors are reported once after process exit', () => {
  const h = harness(); h.start();
  const proc = h.processes[0];
  proc.stdout.write('[download]  50.');
  proc.stdout.write('0% of 10.00MiB at 1.00MiB/s ETA 00:05\n');
  assert.equal(h.messages[0].data.percent, 50);
  proc.stderr.write('ERROR: source unavailable');
  assert.equal(h.messages.length, 1);
  proc.emit('close', 1);
  assert.equal(h.messages[1].channel, 'download-error');
  assert.match(h.messages[1].data, /source unavailable/);
});
