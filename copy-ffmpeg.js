const fs = require('fs');
const path = require('path');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;

const targetDir = path.join(__dirname, 'ffmpeg');
if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir);
}

fs.copyFileSync(ffmpegPath, path.join(targetDir, 'ffmpeg.exe'));
fs.copyFileSync(ffprobePath, path.join(targetDir, 'ffprobe.exe'));
console.log('Copied successfully!');
