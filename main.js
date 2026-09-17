const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');
const { AUDIO_FORMAT, buildAudioArgs, buildOriginalAudioArgs, getSourceAudio } = require('./download-options');
const { watchAudioProgress } = require('./audio-progress');
const { createEngine, describeEngineError } = require('./engine');

let mainWindow;
let downloadProcess = null;
let infoRequests = 0;
let engineUpdating = false;

const engine = createEngine({
  resourcesPath: app.isPackaged ? process.resourcesPath : __dirname,
  userDataPath: app.getPath('userData'),
});
const FFMPEG_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'ffmpeg')
  : path.join(__dirname, 'ffmpeg');

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 800,
    minWidth: 750,
    minHeight: 700,
    frame: false,
    transparent: false,
    backgroundColor: '#0a0a0f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, 'icon.ico'),
  });

  mainWindow.loadFile('index.html');
  mainWindow.setMenuBarVisibility(false);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (downloadProcess) {
    downloadProcess.kill();
  }
  app.quit();
});

// Window controls
ipcMain.on('window-minimize', () => mainWindow.minimize());
ipcMain.on('window-maximize', () => {
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});
ipcMain.on('window-close', () => mainWindow.close());

// Choose download folder
ipcMain.handle('choose-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
  });
  if (result.canceled) return null;
  return result.filePaths[0];
});

// Open folder in explorer
ipcMain.on('open-folder', (event, folderPath) => {
  shell.openPath(folderPath);
});

// Get default download path
ipcMain.handle('get-default-download-path', () => {
  return path.join(app.getPath('downloads'));
});

// Fetch video info
ipcMain.handle('get-engine-info', () => engine.getInfo());
ipcMain.handle('update-engine', async () => {
  if (downloadProcess || infoRequests || engineUpdating) {
    throw new Error('Motoru güncellemeden önce devam eden işlemin bitmesini bekleyin.');
  }
  engineUpdating = true;
  try {
    return await engine.update();
  } finally {
    engineUpdating = false;
  }
});

ipcMain.handle('fetch-video-info', async (event, url) => {
  if (engineUpdating) throw new Error('Motor güncelleniyor. Lütfen bekleyin.');
  infoRequests++;
  return new Promise((resolve, reject) => {
    const args = [
      '--ignore-config',
      '--ffmpeg-location', FFMPEG_DIR,
      '-f', AUDIO_FORMAT,
      '--dump-json',
      '--no-playlist',
      '--',
      url,
    ];

    const proc = spawn(engine.getExecutable(), [...engine.getRuntimeArgs(), ...args], { windowsHide: true });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    proc.on('close', (code) => {
      if (code === 0) {
        try {
          const info = JSON.parse(stdout);
          resolve({
            title: info.title || 'Bilinmeyen',
            thumbnail: info.thumbnail || '',
            duration: info.duration || 0,
            uploader: info.uploader || info.channel || 'Bilinmeyen',
            view_count: info.view_count || 0,
            upload_date: info.upload_date || '',
            description: info.description || '',
            sourceAudio: getSourceAudio(info),
            formats: (info.formats || []).filter(f => f.ext === 'mp4' || f.ext === 'webm' || f.ext === 'm4a').map(f => ({
              format_id: f.format_id,
              ext: f.ext,
              resolution: f.resolution || `${f.width || '?'}x${f.height || '?'}`,
              filesize: f.filesize || f.filesize_approx || 0,
              vcodec: f.vcodec || 'none',
              acodec: f.acodec || 'none',
              fps: f.fps || 0,
              format_note: f.format_note || '',
              height: f.height || 0,
            })),
          });
        } catch (e) {
          reject(new Error('Video bilgisi ayrıştırılamadı.'));
        }
      } else {
        reject(new Error(describeEngineError(stderr || 'Video bilgisi alınamadı.')));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`yt-dlp çalıştırılamadı: ${err.message}`));
    });
  }).finally(() => { infoRequests--; });
});

// Download video
ipcMain.on('start-download', (event, { url, outputPath, formatArgs, isAudio, isOriginalAudio, audioQuality, isFastProcess, duration }) => {
  if (engineUpdating) {
    event.sender.send('download-error', 'Motor güncelleniyor. Lütfen bekleyin.');
    return;
  }
  if (downloadProcess) {
    event.sender.send('download-error', 'Devam eden indirme bitene kadar bekleyin.');
    return;
  }

  const send = (channel, payload) => {
    if (!event.sender.isDestroyed()) event.sender.send(channel, payload);
  };
  let args;
  let audioProgress;
  if (isOriginalAudio) {
    args = buildOriginalAudioArgs({ url, outputPath });
  } else if (isAudio) {
    try {
      audioProgress = watchAudioProgress((data) => {
        if (downloadProcess && !downloadProcess.cancelled) send('download-progress', data);
      }, duration);
      args = buildAudioArgs({ url, outputPath, audioQuality, progressPath: audioProgress.filename }, FFMPEG_DIR);
    } catch (err) {
      audioProgress?.stop();
      event.sender.send('download-error', err.message);
      return;
    }
  } else if (isFastProcess) {
    args = [
      '--ffmpeg-location', FFMPEG_DIR,
      '-f', formatArgs || 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]',
      '--merge-output-format', 'mp4',
      '-o', path.join(outputPath, '%(title)s.%(ext)s'),
      '--newline',
      '--progress',
      '--no-playlist',
      url,
    ];
  } else {
    args = [
      '--ffmpeg-location', FFMPEG_DIR,
      '-f', formatArgs || 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]',
      '--merge-output-format', 'mp4',
      '--recode-video', 'mp4',
      '--postprocessor-args', 'ffmpeg:-c:v libx264 -preset medium -crf 18 -c:a aac -b:a 192k -movflags +faststart',
      '-o', path.join(outputPath, '%(title)s.%(ext)s'),
      '--newline',
      '--progress',
      '--no-playlist',
      url,
    ];
  }

  const proc = spawn(engine.getExecutable(), [...engine.getRuntimeArgs(), ...args], { windowsHide: true });
  downloadProcess = proc;
  let stderr = '';
  let spawnError = '';
  const lines = readline.createInterface({ input: proc.stdout });
  lines.on('line', (line) => {
      if (proc.cancelled) return;
      if (line.startsWith('__YTB_DURATION__:')) audioProgress?.setDuration(line.split(':')[1]);
      // Parse progress
      const progressMatch = line.match(/\[download\]\s+([\d.]+)%\s+of\s+~?\s*([\d.]+\w+)\s+at\s+([\d.]+\w+\/s|Unknown speed)\s+ETA\s+(\S+)/);
      if (progressMatch) {
        send('download-progress', {
          percent: parseFloat(progressMatch[1]),
          totalSize: progressMatch[2],
          speed: progressMatch[3],
          eta: progressMatch[4],
        });
      }

      // Already downloaded
      if (line.includes('[download] 100%') || line.includes('has already been downloaded')) {
        send('download-progress', {
          percent: 100,
          totalSize: '',
          speed: '',
          eta: '00:00',
        });
      }

      // Merging
      if (line.includes('[Merger]') || line.includes('[Merge]')) {
        send('download-status', 'merging');
      }

      // Encoding/Recoding (H.264 re-encode for Premiere Pro)
      if (line.includes('[VideoConvertor]') || line.includes('[ExtractAudio]') || line.includes('[FFmpegVideoConvertor]') || line.includes('Converting video')) {
        send('download-status', 'encoding');
      }

      // Destination file
      const destMatch = line.match(/\[download\] Destination: (.+)/);
      if (destMatch) {
        send('download-status', 'downloading');
      }
  });

  proc.stderr.on('data', (data) => {
    stderr = (stderr + data.toString()).slice(-6000);
  });

  proc.on('close', (code) => {
    audioProgress?.stop();
    if (downloadProcess === proc) downloadProcess = null;
    if (proc.cancelled) {
      send('download-cancelled');
    } else if (code === 0) {
      send('download-complete', outputPath);
    } else {
      send('download-error', describeEngineError(spawnError || stderr || `İndirme hata kodu ile sonlandı: ${code}`));
    }
  });

  proc.on('error', (err) => {
    spawnError = `yt-dlp başlatılamadı: ${err.message}`;
  });
});

// Cancel download
ipcMain.on('cancel-download', () => {
  if (downloadProcess) {
    const proc = downloadProcess;
    proc.cancelled = true;
    // Stop the encoder too, so a cancelled conversion cannot keep writing files.
    if (process.platform === 'win32' && proc.pid) {
      const killer = spawn('taskkill', ['/pid', String(proc.pid), '/t', '/f'], { windowsHide: true });
      killer.on('error', () => proc.kill());
      killer.on('close', (code) => { if (code !== 0) proc.kill(); });
    } else {
      proc.kill();
    }
  }
});
