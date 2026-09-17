const path = require('path');

const AUDIO_FORMAT = 'bestaudio/best';
const AUDIO_QUALITIES = ['320K', '192K', '128K'];

function buildAudioArgs({ url, outputPath, audioQuality = '320K', progressPath }, ffmpegDir) {
  if (!AUDIO_QUALITIES.includes(audioQuality)) {
    throw new Error('MP3 kalitesi 320, 192 veya 128 kbps olmalı.');
  }
  return [
    '--ignore-config',
    '--ffmpeg-location', ffmpegDir,
    '-f', AUDIO_FORMAT,
    '-x', '--audio-format', 'mp3',
    '--audio-quality', audioQuality,
    '--postprocessor-args', `ExtractAudio+ffmpeg_o:-c:a libmp3lame -b:a ${audioQuality.toLowerCase()} -compression_level 2${progressPath ? ` -progress "${progressPath.replace(/\\/g, '/')}" -stats_period 0.5` : ''}`,
    ...(progressPath ? ['--print', 'before_dl:__YTB_DURATION__:%(duration)s', '--no-simulate'] : []),
    '-o', path.join(outputPath, `%(title).150B [%(id)s] - ${parseInt(audioQuality, 10)}kbps.%(ext)s`),
    '--newline', '--progress', '--no-playlist',
    '--', url,
  ];
}

function buildOriginalAudioArgs({ url, outputPath }) {
  return [
    '--ignore-config', '-f', 'bestaudio',
    '-o', path.join(outputPath, '%(title).150B [%(id)s] - original.%(ext)s'),
    '--newline', '--progress', '--no-playlist', '--', url,
  ];
}

// Use the format actually selected by yt-dlp, whose ranking accounts for codecs.
function getSourceAudio(info) {
  const source = info.requested_downloads?.[0] || info;
  return {
    codec: source.acodec && source.acodec !== 'none' ? source.acodec : null,
    bitrate: source.abr > 0 ? source.abr : null,
    sampleRate: source.asr > 0 ? source.asr : null,
    channels: source.audio_channels > 0 ? source.audio_channels : null,
  };
}

module.exports = { AUDIO_FORMAT, AUDIO_QUALITIES, buildAudioArgs, buildOriginalAudioArgs, getSourceAudio };
