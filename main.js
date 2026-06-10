const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');

let mainWindow;
let downloadProcess = null;

const YT_DLP_PATH = app.isPackaged
  ? path.join(process.resourcesPath, 'yt-dlp.exe')
  : path.join(__dirname, 'yt-dlp.exe');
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
ipcMain.handle('fetch-video-info', async (event, url) => {
  return new Promise((resolve, reject) => {
    const args = [
      '--ffmpeg-location', FFMPEG_DIR,
      '--dump-json',
      '--no-playlist',
      url,
    ];

    const proc = spawn(YT_DLP_PATH, args);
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
        reject(new Error(stderr || 'Video bilgisi alınamadı.'));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`yt-dlp çalıştırılamadı: ${err.message}`));
    });
  });
});

// Download video
ipcMain.on('start-download', (event, { url, outputPath, formatArgs, isAudio, audioQuality, isFastProcess }) => {
  if (downloadProcess) {
    downloadProcess.kill();
    downloadProcess = null;
  }

  let args;
  if (isAudio) {
    args = [
      '--ffmpeg-location', FFMPEG_DIR,
      '-f', formatArgs || 'ba',
      '-x', '--audio-format', 'mp3',
      '--audio-quality', audioQuality || '192K',
      '--postprocessor-args', 'ExtractAudio:-joint_stereo 0',
      '-o', path.join(outputPath, '%(title)s.%(ext)s'),
      '--newline',
      '--progress',
      '--no-playlist',
      url,
    ];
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

  downloadProcess = spawn(YT_DLP_PATH, args);

  downloadProcess.stdout.on('data', (data) => {
    const output = data.toString();
    const lines = output.split('\n');

    for (const line of lines) {
      // Parse progress
      const progressMatch = line.match(/\[download\]\s+([\d.]+)%\s+of\s+~?\s*([\d.]+\w+)\s+at\s+([\d.]+\w+\/s|Unknown speed)\s+ETA\s+(\S+)/);
      if (progressMatch) {
        event.sender.send('download-progress', {
          percent: parseFloat(progressMatch[1]),
          totalSize: progressMatch[2],
          speed: progressMatch[3],
          eta: progressMatch[4],
        });
      }

      // Already downloaded
      if (line.includes('[download] 100%') || line.includes('has already been downloaded')) {
        event.sender.send('download-progress', {
          percent: 100,
          totalSize: '',
          speed: '',
          eta: '00:00',
        });
      }

      // Merging
      if (line.includes('[Merger]') || line.includes('[Merge]')) {
        event.sender.send('download-status', 'merging');
      }

      // Encoding/Recoding (H.264 re-encode for Premiere Pro)
      if (line.includes('[VideoConvertor]') || line.includes('[ExtractAudio]') || line.includes('[FFmpegVideoConvertor]') || line.includes('Converting video')) {
        event.sender.send('download-status', 'encoding');
      }

      // Destination file
      const destMatch = line.match(/\[download\] Destination: (.+)/);
      if (destMatch) {
        event.sender.send('download-status', 'downloading');
      }
    }
  });

  downloadProcess.stderr.on('data', (data) => {
    const output = data.toString();
    if (output.includes('ERROR')) {
      event.sender.send('download-error', output);
    }
  });

  downloadProcess.on('close', (code) => {
    downloadProcess = null;
    if (code === 0) {
      event.sender.send('download-complete', outputPath);
    } else {
      event.sender.send('download-error', `İndirme hata kodu ile sonlandı: ${code}`);
    }
  });

  downloadProcess.on('error', (err) => {
    downloadProcess = null;
    event.sender.send('download-error', `yt-dlp başlatılamadı: ${err.message}`);
  });
});

// Cancel download
ipcMain.on('cancel-download', () => {
  if (downloadProcess) {
    downloadProcess.kill();
    downloadProcess = null;
  }
});
