// ========================================
// YTB Downloader - Renderer Process
// ========================================

(function () {
  'use strict';

  // --- DOM Elements ---
  const $ = (id) => document.getElementById(id);

  const urlInput = $('urlInput');
  const btnPaste = $('btnPaste');
  const btnFetch = $('btnFetch');
  const btnFolder = $('btnFolder');
  const folderPathText = $('folderPathText');
  const videoCard = $('videoCard');
  const videoThumb = $('videoThumb');
  const videoDuration = $('videoDuration');
  const videoTitle = $('videoTitle');
  const videoUploader = $('videoUploader');
  const videoViews = $('videoViews');
  const videoDate = $('videoDate');
  const formatGrid = $('formatGrid');
  const btnDownload = $('btnDownload');
  const progressSection = $('progressSection');
  const progressTitle = $('progressTitle');
  const progressPercent = $('progressPercent');
  const progressFill = $('progressFill');
  const progressSpeed = $('progressSpeed');
  const progressSize = $('progressSize');
  const progressEta = $('progressEta');
  const btnCancel = $('btnCancel');
  const successCard = $('successCard');
  const btnOpenFolder = $('btnOpenFolder');
  const btnNewDownload = $('btnNewDownload');
  const errorBanner = $('errorBanner');
  const errorText = $('errorText');
  const btnDismissError = $('btnDismissError');

  // --- State ---
  let downloadPath = '';
  let currentVideoInfo = null;
  let selectedFormat = 'best';
  let isLoading = false;

  // --- Format Presets (Premiere Pro uyumlu H.264 + AAC) ---
  const FORMAT_PRESETS = [
    { id: 'best', label: 'En İyi', tag: 'AUTO', args: 'bv*[vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b' },
    { id: '2160', label: '4K', tag: '2160p', args: 'bv*[height<=2160][vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[height<=2160][ext=mp4]+ba[ext=m4a]/bv*[height<=2160]+ba/b[height<=2160]' },
    { id: '1080', label: 'Full HD', tag: '1080p', args: 'bv*[height<=1080][vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]' },
    { id: '720', label: 'HD', tag: '720p', args: 'bv*[height<=720][vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720]' },
    { id: '480', label: 'SD', tag: '480p', args: 'bv*[height<=480][vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[height<=480][ext=mp4]+ba[ext=m4a]/bv*[height<=480]+ba/b[height<=480]' },
    { id: 'audio_320', label: 'Ses (320k)', tag: 'MP3', args: 'ba', kbps: '320K' },
    { id: 'audio_192', label: 'Ses (192k)', tag: 'MP3', args: 'ba', kbps: '192K' },
    { id: 'audio_128', label: 'Ses (128k)', tag: 'MP3', args: 'ba', kbps: '128K' },
  ];

  // --- Helpers ---
  function formatDuration(seconds) {
    if (!seconds) return '0:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  function formatViews(count) {
    if (!count) return '—';
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M görüntüleme`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K görüntüleme`;
    return `${count} görüntüleme`;
  }

  function formatDate(dateStr) {
    if (!dateStr || dateStr.length !== 8) return '—';
    const y = dateStr.slice(0, 4);
    const m = dateStr.slice(4, 6);
    const d = dateStr.slice(6, 8);
    return `${d}.${m}.${y}`;
  }

  function shortenPath(p) {
    if (!p) return 'İndirilenler';
    const parts = p.replace(/\\/g, '/').split('/');
    if (parts.length <= 2) return p;
    return `.../${parts.slice(-2).join('/')}`;
  }

  function isValidYoutubeUrl(url) {
    return /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/|embed\/)|youtu\.be\/)/.test(url);
  }

  function showError(msg) {
    errorText.textContent = msg;
    errorBanner.classList.remove('hidden');
  }

  function hideError() {
    errorBanner.classList.add('hidden');
  }

  function setLoading(loading) {
    isLoading = loading;
    btnFetch.disabled = loading;
    if (loading) {
      btnFetch.innerHTML = '<div class="spinner"></div> Bilgi alınıyor...';
    } else {
      btnFetch.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        Video Bilgisini Getir
      `;
    }
  }

  // --- Init ---
  async function init() {
    downloadPath = await window.api.getDefaultDownloadPath();
    folderPathText.textContent = shortenPath(downloadPath);
    folderPathText.title = downloadPath;
    setupListeners();
    setupDownloadListeners();
    renderFormatChips();
    urlInput.focus();
  }

  // --- Format Chips ---
  function renderFormatChips() {
    formatGrid.innerHTML = '';
    FORMAT_PRESETS.forEach((preset) => {
      const chip = document.createElement('button');
      chip.className = `format-chip${preset.id === selectedFormat ? ' active' : ''}`;
      chip.dataset.id = preset.id;
      chip.innerHTML = `${preset.label} <span class="quality-tag">${preset.tag}</span>`;
      chip.addEventListener('click', () => {
        selectedFormat = preset.id;
        document.querySelectorAll('.format-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
      });
      formatGrid.appendChild(chip);
    });
  }

  // --- Event Listeners ---
  function setupListeners() {
    // Title bar
    $('btnMinimize').addEventListener('click', () => window.api.minimize());
    $('btnMaximize').addEventListener('click', () => window.api.maximize());
    $('btnClose').addEventListener('click', () => window.api.close());

    // Paste
    btnPaste.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          urlInput.value = text;
          urlInput.focus();
        }
      } catch {
        // Clipboard permission may be denied
      }
    });

    // Fetch
    btnFetch.addEventListener('click', fetchVideoInfo);

    // Enter key on input
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !isLoading) fetchVideoInfo();
    });

    // Folder picker
    btnFolder.addEventListener('click', async () => {
      const folder = await window.api.chooseFolder();
      if (folder) {
        downloadPath = folder;
        folderPathText.textContent = shortenPath(folder);
        folderPathText.title = folder;
      }
    });

    // Download
    btnDownload.addEventListener('click', startDownload);

    // Cancel
    btnCancel.addEventListener('click', () => {
      window.api.cancelDownload();
      progressSection.classList.add('hidden');
    });

    // Error dismiss
    btnDismissError.addEventListener('click', hideError);

    // New download
    btnNewDownload.addEventListener('click', resetToInitial);
  }

  // --- Fetch Video Info ---
  async function fetchVideoInfo() {
    const url = urlInput.value.trim();
    if (!url) {
      showError('Lütfen bir YouTube linki gir.');
      return;
    }
    if (!isValidYoutubeUrl(url)) {
      showError('Geçerli bir YouTube linki gir. (youtube.com veya youtu.be)');
      return;
    }

    hideError();
    videoCard.classList.add('hidden');
    successCard.classList.add('hidden');
    progressSection.classList.add('hidden');
    setLoading(true);

    try {
      const info = await window.api.fetchVideoInfo(url);
      currentVideoInfo = info;

      videoThumb.src = info.thumbnail;
      videoDuration.textContent = formatDuration(info.duration);
      videoTitle.textContent = info.title;
      videoUploader.textContent = info.uploader;
      videoViews.textContent = formatViews(info.view_count);
      videoDate.textContent = formatDate(info.upload_date);

      videoCard.classList.remove('hidden');
    } catch (err) {
      showError(err.message || 'Video bilgisi alınamadı.');
    } finally {
      setLoading(false);
    }
  }

  // --- Start Download ---
  function startDownload() {
    const url = urlInput.value.trim();
    if (!url || !currentVideoInfo) return;

    hideError();
    successCard.classList.add('hidden');
    progressSection.classList.remove('hidden');

    progressPercent.textContent = '0%';
    progressFill.style.width = '0%';
    progressTitle.textContent = 'İndiriliyor...';
    progressSpeed.textContent = 'Hız: —';
    progressSize.textContent = 'Boyut: —';
    progressEta.textContent = 'Kalan: —';

    btnDownload.disabled = true;

    const preset = FORMAT_PRESETS.find((p) => p.id === selectedFormat);
    const formatArgs = preset ? preset.args : FORMAT_PRESETS[0].args;
    const isAudio = preset && preset.id.startsWith('audio');
    const audioQuality = isAudio ? preset.kbps : null;
    const isFastProcess = $('optFast') ? $('optFast').checked : true;

    window.api.startDownload({
      url,
      outputPath: downloadPath,
      formatArgs,
      isAudio,
      audioQuality,
      isFastProcess,
    });
  }

  // --- Download Listeners ---
  function setupDownloadListeners() {
    window.api.onProgress((data) => {
      const pct = Math.min(data.percent, 100);
      progressPercent.textContent = `${pct.toFixed(1)}%`;
      progressFill.style.width = `${pct}%`;
      if (data.speed) progressSpeed.textContent = `Hız: ${data.speed}`;
      if (data.totalSize) progressSize.textContent = `Boyut: ${data.totalSize}`;
      if (data.eta) progressEta.textContent = `Kalan: ${data.eta}`;
    });

    window.api.onStatus((status) => {
      if (status === 'merging') {
        progressTitle.textContent = 'Dosyalar Birleştiriliyor (Lütfen Bekleyin)...';
        progressPercent.textContent = '';
        progressFill.style.width = '100%';
        progressFill.style.backgroundColor = '#f59e0b';
      } else if (status === 'encoding') {
        progressTitle.textContent = 'Yeniden Kodlanıyor (Bu işlem uzun sürebilir)...';
        progressPercent.textContent = '';
        progressFill.style.width = '100%';
        progressFill.style.backgroundColor = '#f59e0b';
      } else if (status === 'downloading') {
        progressTitle.textContent = 'İndiriliyor...';
        progressFill.style.backgroundColor = '';
      }
    });

    window.api.onComplete((folderPath) => {
      progressSection.classList.add('hidden');
      successCard.classList.remove('hidden');
      btnDownload.disabled = false;

      btnOpenFolder.onclick = () => {
        window.api.openFolder(folderPath);
      };
    });

    window.api.onError((msg) => {
      progressSection.classList.add('hidden');
      btnDownload.disabled = false;
      showError(msg);
    });
  }

  // --- Reset ---
  function resetToInitial() {
    urlInput.value = '';
    videoCard.classList.add('hidden');
    successCard.classList.add('hidden');
    progressSection.classList.add('hidden');
    hideError();
    currentVideoInfo = null;
    selectedFormat = 'best';
    renderFormatChips();
    btnDownload.disabled = false;
    urlInput.focus();
  }

  // --- Boot ---
  init();
})();
