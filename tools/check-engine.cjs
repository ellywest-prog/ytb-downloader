const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const versions = require('../engine-versions.json');
for (const [file, expected] of [['yt-dlp.exe', versions.ytDlp], ['runtime/node.exe', `v${versions.node}`]]) {
  const actual = execFileSync(path.join(root, file), ['--version'], { encoding: 'utf8', windowsHide: true }).trim();
  if (actual !== expected) throw new Error(`${file}: expected ${expected}, got ${actual}. Update engine-versions.json.`);
}
if (!fs.existsSync(path.join(root, 'runtime/LICENSE.node.txt'))) throw new Error('Node runtime license is missing.');
console.log(`Engine bundle verified: yt-dlp ${versions.ytDlp}, Node ${versions.node}`);
