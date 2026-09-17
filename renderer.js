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
  let selectedFormat = 'audio_320';
  let selectedMode = 'audio';
  let lastAudioFormat = 'audio_320';
  let lastVideoFormat = 'best';
  let isLoading = false;
  let isDownloading = false;
  let isUpdatingEngine = false;
  let fetchedUrl = '';
  let activePreset = null;

  // --- Format Presets (Premiere Pro uyumlu H.264 + AAC) ---
  const FORMAT_PRESETS = [
    { id: 'original', label: 'Orijinal ses', original: true },
    { id: 'best', label: 'En İyi', tag: 'AUTO', args: 'bv*[vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b' },
    { id: '2160', label: '4K', tag: '2160p', args: 'bv*[height<=2160][vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[height<=2160][ext=mp4]+ba[ext=m4a]/bv*[height<=2160]+ba/b[height<=2160]' },
    { id: '1080', label: 'Full HD', tag: '1080p', args: 'bv*[height<=1080][vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]' },
    { id: '720', label: 'HD', tag: '720p', args: 'bv*[height<=720][vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720]' },
    { id: '480', label: 'SD', tag: '480p', args: 'bv*[height<=480][vcodec~="^avc"]+ba[acodec~="^mp4a"]/bv*[height<=480][ext=mp4]+ba[ext=m4a]/bv*[height<=480]+ba/b[height<=480]' },
    { id: 'audio_320', label: '320', description: 'Kalite öncelikli', kbps: '320K' },
    { id: 'audio_192', label: '192', description: 'Dengeli boyut', kbps: '192K' },
    { id: 'audio_128', label: '128', description: 'Daha küçük dosya', kbps: '128K' },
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
    btnFetch.disabled = loading || isDownloading || isUpdatingEngine;
    urlInput.disabled = loading || isDownloading || isUpdatingEngine;
    btnPaste.disabled = loading || isDownloading || isUpdatingEngine;
    $('btnUpdateEngine').disabled = loading || isDownloading || isUpdatingEngine;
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
    refreshEngineInfo();
  }

  async function refreshEngineInfo() {
    try {
      const info = await window.api.getEngineInfo();
      if (!isUpdatingEngine) $('engineStatus').textContent = `Motor ${info.version} · ${info.runtime}`;
    } catch {
      if (!isUpdatingEngine) $('engineStatus').textContent = 'Motor veya JavaScript ortamı kontrol edilemedi. Güncel kurulumu kullanın.';
    }
  }

  async function updateEngine() {
    if (isLoading || isDownloading || isUpdatingEngine) return;
    isUpdatingEngine = true;
    hideError();
    $('btnUpdateEngine').disabled = true;
    $('btnUpdateEngine').textContent = 'Güncelleniyor...';
    $('engineStatus').textContent = 'Resmi kaynaktan güncelleme kontrol ediliyor...';
    btnFetch.disabled = btnDownload.disabled = btnPaste.disabled = urlInput.disabled = true;
    try {
      const info = await window.api.updateEngine();
      $('engineStatus').textContent = `Motor hazır · ${info.version}`;
      // Previously fetched URLs/formats may be stale after an extractor update.
      currentVideoInfo = null;
      fetchedUrl = '';
      videoCard.classList.add('hidden');
      successCard.classList.add('hidden');
    } catch (err) {
      $('engineStatus').textContent = 'Güncelleme tamamlanamadı; mevcut motor korundu.';
      showError(err.message || 'Motor güncellenemedi.');
    } finally {
      isUpdatingEngine = false;
      $('btnUpdateEngine').disabled = false;
      $('btnUpdateEngine').textContent = 'Motoru güncelle';
      btnFetch.disabled = btnDownload.disabled = btnPaste.disabled = urlInput.disabled = false;
    }
  }

  // --- Format Chips ---
  function renderFormatChips() {
    formatGrid.innerHTML = '';
    const isAudio = selectedMode === 'audio';
    const isOriginal = selectedMode === 'original';
    formatGrid.classList.toggle('audio-grid', isAudio);
    formatGrid.classList.toggle('hidden', isOriginal);
    $('originalAudioNote').classList.toggle('hidden', !isOriginal);
    $('audioQualityNote').classList.toggle('hidden', isOriginal);
    $('audioDetails').classList.toggle('hidden', selectedMode === 'video');
    $('processSection').classList.toggle('hidden', selectedMode !== 'video');
    ['audio', 'original', 'video'].forEach((mode) => {
      const tab = $({ audio: 'modeAudio', original: 'modeOriginal', video: 'modeVideo' }[mode]);
      tab.classList.toggle('active', mode === selectedMode);
      tab.setAttribute('aria-pressed', String(mode === selectedMode));
    });
    FORMAT_PRESETS.filter((p) => !p.original && !isOriginal && Boolean(p.kbps) === isAudio).forEach((preset) => {
      const chip = document.createElement('button');
      chip.className = `format-chip${preset.id === selectedFormat ? ' active' : ''}`;
      chip.dataset.id = preset.id;
      chip.disabled = isDownloading;
      chip.setAttribute('aria-pressed', String(preset.id === selectedFormat));
      chip.innerHTML = isAudio
        ? `<span class="bitrate">${preset.label} <small>kbps</small></span><span class="quality-description">${preset.description}</span><span class="quality-size">${estimateAudioSize(preset)}</span><span class="selection-dot" aria-hidden="true"></span>`
        : `${preset.label} <span class="quality-tag">${preset.tag}</span>`;
      chip.addEventListener('click', () => {
        selectedFormat = preset.id;
        if (isAudio) lastAudioFormat = preset.id;
        else lastVideoFormat = preset.id;
        renderFormatChips();
        formatGrid.querySelector(`[data-id="${preset.id}"]`).focus();
      });
      formatGrid.appendChild(chip);
    });
    updateSelectionDetails();
  }

  function estimateAudioSize(preset) {
    const seconds = currentVideoInfo?.duration;
    if (!seconds) return 'Boyut süreye göre değişir';
    const mb = seconds * parseInt(preset.kbps, 10) / 8000;
    return `Yaklaşık ${mb.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`;
  }

  function updateSelectionDetails() {
    const preset = FORMAT_PRESETS.find((p) => p.id === selectedFormat);
    $('downloadLabel').textContent = preset.original ? 'Orijinal Sesi İndir · Dönüştürmeden' : preset.kbps ? `MP3 İndir · ${preset.label} kbps` : `Video İndir · ${preset.label}`;
    $('downloadSummary').textContent = preset.original ? 'Kaynak biçimi · Yeniden kodlama yok · Ek ses kaybı yok' : preset.kbps
      ? `MP3 · ${preset.label} kbps · ${estimateAudioSize(preset)}`
      : `MP4 · ${preset.tag === 'AUTO' ? 'Mevcut en iyi çözünürlük' : preset.tag + ' değerine kadar'}`;
    const source = currentVideoInfo?.sourceAudio;
    const details = [];
    if (source?.codec) details.push(source.codec.toUpperCase());
    if (source?.bitrate) details.push(`≈ ${Math.round(source.bitrate)} kbps`);
    if (source?.sampleRate) details.push(`${(source.sampleRate / 1000).toLocaleString('tr-TR')} kHz`);
    if (source?.channels) details.push(`${source.channels} kanal`);
    $('sourceAudio').textContent = details.length
      ? `Kaynak ses: ${details.join(' · ')}${source.bitrate ? '' : ' · Bit hızı bildirilmedi'}`
      : 'Kaynak ses: Kalite bilgisi bildirilmedi; mevcut en iyi ses seçilecek.';
  }

  function setDownloading(value) {
    isDownloading = value;
    [btnDownload, btnFetch, btnFolder, btnPaste, urlInput, $('modeAudio'), $('modeOriginal'), $('modeVideo'), $('optFast'), $('optReencode')].forEach((control) => {
      control.disabled = value;
    });
    formatGrid.querySelectorAll('button').forEach((button) => { button.disabled = value; });
    btnCancel.disabled = false;
    $('btnUpdateEngine').disabled = value;
  }

  // --- Event Listeners ---
  function setupListeners() {
    $('btnUpdateEngine').addEventListener('click', updateEngine);
    ['audio', 'original', 'video'].forEach((mode) => {
      $({ audio: 'modeAudio', original: 'modeOriginal', video: 'modeVideo' }[mode]).addEventListener('click', () => {
        selectedMode = mode;
        selectedFormat = mode === 'original' ? 'original' : mode === 'audio' ? lastAudioFormat : lastVideoFormat;
        renderFormatChips();
      });
    });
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
      btnCancel.disabled = true;
      progressTitle.textContent = 'İndirme durduruluyor...';
    });

    // Error dismiss
    btnDismissError.addEventListener('click', hideError);

    // New download
    btnNewDownload.addEventListener('click', resetToInitial);
  }

  // --- Fetch Video Info ---
  async function fetchVideoInfo() {
    if (isLoading || isDownloading || isUpdatingEngine) return;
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
    currentVideoInfo = null;
    fetchedUrl = '';

    try {
      const info = await window.api.fetchVideoInfo(url);
      currentVideoInfo = info;
      fetchedUrl = url;

      videoThumb.src = info.thumbnail;
      videoDuration.textContent = formatDuration(info.duration);
      videoTitle.textContent = info.title;
      videoUploader.textContent = info.uploader;
      videoViews.textContent = formatViews(info.view_count);
      videoDate.textContent = formatDate(info.upload_date);

      videoCard.classList.remove('hidden');
      renderFormatChips();
    } catch (err) {
      showError(err.message || 'Video bilgisi alınamadı.');
    } finally {
      setLoading(false);
    }
  }

  // --- Start Download ---
  function startDownload() {
    const url = urlInput.value.trim();
    if (isDownloading || isLoading || isUpdatingEngine || !url || !currentVideoInfo) return;
    if (url !== fetchedUrl) {
      showError('Bağlantı değişti. İndirmeden önce video bilgisini yeniden getir.');
      return;
    }

    hideError();
    successCard.classList.add('hidden');
    progressSection.classList.remove('hidden');

    progressPercent.textContent = '0%';
    progressFill.style.width = '0%';
    progressFill.style.background = '';
    progressTitle.textContent = 'İndiriliyor...';
    progressSpeed.textContent = 'Hız: —';
    progressSize.textContent = 'Boyut: —';
    progressEta.textContent = 'Kalan: —';

    setDownloading(true);

    const preset = FORMAT_PRESETS.find((p) => p.id === selectedFormat);
    activePreset = preset;
    const formatArgs = preset?.args;
    const isAudio = preset && preset.id.startsWith('audio');
    const audioQuality = isAudio ? preset.kbps : null;
    const isFastProcess = $('optFast') ? $('optFast').checked : true;

    window.api.startDownload({
      url,
      outputPath: downloadPath,
      formatArgs,
      isAudio,
      isOriginalAudio: Boolean(preset.original),
      audioQuality,
      isFastProcess,
      duration: currentVideoInfo.duration,
    });
    progressSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // --- Download Listeners ---
  function setupDownloadListeners() {
    window.api.onProgress((data) => {
      if (!isDownloading || btnCancel.disabled) return;
      if (data.phase === 'encoding') {
        progressTitle.textContent = `MP3 hazırlanıyor · ${activePreset.label} kbps`;
        progressPercent.textContent = data.percent == null ? 'İşleniyor' : `${data.percent.toFixed(1)}%`;
        progressFill.style.width = data.percent == null ? '0%' : `${data.percent}%`;
        progressFill.style.background = '#f59e0b';
        progressSpeed.textContent = data.speed ? `İşleme: ${data.speed.toFixed(1)}×` : 'İşleme: —';
        progressSize.textContent = `İşlenen: ${formatDuration(data.processedSeconds)}`;
        progressEta.textContent = data.remainingSeconds == null ? 'Kalan: hesaplanıyor...' : `Kalan: ~${formatDuration(Math.ceil(data.remainingSeconds))}`;
        return;
      }
      const pct = Math.min(data.percent, 100);
      progressPercent.textContent = `${pct.toFixed(1)}%`;
      progressFill.style.width = `${pct}%`;
      if (data.speed) progressSpeed.textContent = `Hız: ${data.speed}`;
      if (data.totalSize) progressSize.textContent = `Boyut: ${data.totalSize}`;
      if (data.eta) progressEta.textContent = `Kalan: ${data.eta}`;
    });

    window.api.onStatus((status) => {
      if (!isDownloading || btnCancel.disabled) return;
      if (status === 'merging') {
        progressTitle.textContent = 'Dosyalar Birleştiriliyor (Lütfen Bekleyin)...';
        progressPercent.textContent = '';
        progressFill.style.width = '100%';
        progressFill.style.background = '#f59e0b';
      } else if (status === 'encoding') {
        progressTitle.textContent = activePreset?.kbps ? `MP3 hazırlanıyor · ${activePreset.label} kbps...` : 'Video yeniden kodlanıyor...';
        progressPercent.textContent = '';
        progressFill.style.width = activePreset?.kbps ? '0%' : '100%';
        progressFill.style.background = '#f59e0b';
        progressSpeed.textContent = 'İşleme: —';
        progressSize.textContent = 'Kaynak ses indirildi';
        progressEta.textContent = 'Kalan: hesaplanıyor...';
      } else if (status === 'downloading') {
        progressTitle.textContent = 'İndiriliyor...';
        progressFill.style.background = '';
      }
    });

    window.api.onComplete((folderPath) => {
      progressSection.classList.add('hidden');
      successCard.classList.remove('hidden');
      setDownloading(false);
      $('successSubtitle').textContent = activePreset?.original ? 'Orijinal ses, dönüştürülmeden kaydedildi.' : activePreset?.kbps
        ? `MP3 · ${activePreset.label} kbps olarak kaydedildi.` : 'Video başarıyla kaydedildi.';
      successCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      btnOpenFolder.onclick = () => {
        window.api.openFolder(folderPath);
      };
    });

    window.api.onError((msg) => {
      progressSection.classList.add('hidden');
      setDownloading(false);
      showError(msg);
    });
    window.api.onCancelled(() => {
      progressSection.classList.add('hidden');
      setDownloading(false);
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
    fetchedUrl = '';
    renderFormatChips();
    btnDownload.disabled = false;
    urlInput.focus();
  }

  // --- Boot ---
  init();
})();
