(() => {
  const SESSION_KEY_STORAGE = 'civiclens_gemini_api_key';
  const REPORTS_STORAGE_KEY = 'civiclens_pune_reports_v1';
  const PREFS_STORAGE_KEY = 'civiclens_pune_prefs_v1';

  const SAMPLES = {
    1: {
      title: 'Marathi PMC Water-Cut & Road Diversion Public Notice',
      svgPath: '/samples/sample-pmc-notice.svg',
      station: 'Shivajinagar',
      text: '',
      filename: 'pmc-water-cut-road-diversion-notice.png',
    },
    2: {
      title: 'Blocked Tactile Path & Broken Footpath outside District Court Metro',
      svgPath: '/samples/sample-tactile-footpath.svg',
      station: 'Civil Court (District Court)',
      text: 'District Court Metro Gate 2 footpath concrete is broken with an open pit and a two-wheeler + barricade blocking the yellow tactile guiding path.',
      filename: 'district-court-metro-tactile-hazard.png',
    },
    3: {
      title: 'Hindi/Marathi Commuter Accessibility Complaint (Hinjewadi Phase 1)',
      svgPath: '/samples/sample-hinjewadi-metro.svg',
      station: 'Hinjewadi Phase 1',
      text: 'हिंजवडी फेज १ मेट्रो स्टेशन के गेट A की लिफ्ट पिछले ४ दिनों से बंद है। व्हीलचेअर रॅम्पवर पाणी साचले आहे आणि वृद्ध व दिव्यांग प्रवाशांना खूप त्रास होत आहे. कृपया तात्काळ दुरुस्ती करा.',
      filename: 'hinjewadi-phase1-accessibility.png',
    },
  };

  const AUTHORITY_EMAILS = {
    PMC: 'pmc@punecorporation.org',
    PCMC: 'sarathi@pcmcindia.gov.in',
    'Pune Metro (MahaMetro)': 'customercare@punemetrorail.org',
  };

  // State
  let serverHasKey = false;
  let currentImage = null; // { data: base64, mimeType, previewUrl, filename }
  let currentAudio = null; // { data: base64, mimeType, url }
  let currentResult = null;
  let currentActiveLang = 'english';
  let cameraStream = null;

  // Voice recording state
  let isRecording = false;
  let speechRecognition = null;
  let mediaRecorder = null;
  let audioChunks = [];
  let voiceTimerInterval = null;
  let voiceSeconds = 0;

  // Elements
  const el = {
    btnLargeText: document.getElementById('btn-large-text'),
    btnHighContrast: document.getElementById('btn-high-contrast'),
    btnApiDrawer: document.getElementById('btn-api-drawer'),
    apiDrawer: document.getElementById('api-key-drawer'),
    apiStatusDot: document.getElementById('api-status-dot'),
    apiKeyBadge: document.getElementById('api-key-badge'),
    apiKeyForm: document.getElementById('api-key-form'),
    apiKeyInput: document.getElementById('api-key-input'),
    btnToggleKeyVis: document.getElementById('btn-toggle-key-vis'),
    btnClearKey: document.getElementById('btn-clear-key'),
    btnCloseDrawer: document.getElementById('btn-close-drawer'),

    alertBanner: document.getElementById('alert-banner'),
    alertBannerText: document.getElementById('alert-banner-text'),
    btnDismissAlert: document.getElementById('btn-dismiss-alert'),

    dropzone: document.getElementById('dropzone'),
    photoInput: document.getElementById('photo-input'),
    cameraFallbackInput: document.getElementById('camera-fallback-input'),
    btnBrowsePhoto: document.getElementById('btn-browse-photo'),
    btnOpenCamera: document.getElementById('btn-open-camera'),
    dropzoneEmpty: document.getElementById('dropzone-empty'),
    dropzonePreview: document.getElementById('dropzone-preview'),
    previewImg: document.getElementById('preview-img'),
    previewLabel: document.getElementById('preview-label'),
    btnRemovePhoto: document.getElementById('btn-remove-photo'),

    cameraModal: document.getElementById('camera-modal'),
    cameraVideo: document.getElementById('camera-video'),
    btnCloseCamera: document.getElementById('btn-close-camera'),
    btnCancelCamera: document.getElementById('btn-cancel-camera'),
    btnSnapPhoto: document.getElementById('btn-snap-photo'),

    voiceLang: document.getElementById('voice-lang'),
    btnVoiceRecord: document.getElementById('btn-voice-record'),
    voiceBtnLabel: document.getElementById('voice-btn-label'),
    voiceStatusBar: document.getElementById('voice-status-bar'),
    voiceStatusText: document.getElementById('voice-status-text'),
    voiceTimer: document.getElementById('voice-timer'),
    audioClipBar: document.getElementById('audio-clip-bar'),
    audioPlayback: document.getElementById('audio-playback'),
    btnRemoveAudio: document.getElementById('btn-remove-audio'),

    complaintText: document.getElementById('complaint-text'),
    stationSelect: document.getElementById('station-select'),
    analyzeForm: document.getElementById('analyze-form'),
    btnClearForm: document.getElementById('btn-clear-form'),
    btnAnalyze: document.getElementById('btn-analyze'),

    loadingSection: document.getElementById('loading-section'),
    resultsSection: document.getElementById('results-section'),

    resCategory: document.getElementById('res-category'),
    resUrgency: document.getElementById('res-urgency'),
    resStationTag: document.getElementById('res-station-tag'),
    resTitle: document.getElementById('res-title'),
    resAuthority: document.getElementById('res-authority'),
    resDepartment: document.getElementById('res-department'),

    btnReadAloud: document.getElementById('btn-read-aloud'),
    readAloudLabel: document.getElementById('read-aloud-label'),
    langTabs: Array.from(document.querySelectorAll('.lang-tab')),
    resSummaryText: document.getElementById('res-summary-text'),

    resImpactScore: document.getElementById('res-impact-score'),
    resImpactLabel: document.getElementById('res-impact-label'),
    resImpactMeter: document.getElementById('res-impact-meter'),
    resActionSteps: document.getElementById('res-action-steps'),

    resGrievanceDraft: document.getElementById('res-grievance-draft'),
    btnCopyLetter: document.getElementById('btn-copy-letter'),
    btnMailtoLetter: document.getElementById('btn-mailto-letter'),
    btnWhatsappShare: document.getElementById('btn-whatsapp-share'),

    jsonTimestamp: document.getElementById('json-timestamp'),
    btnCopyJson: document.getElementById('btn-copy-json'),
    resRawJson: document.getElementById('res-raw-json'),

    totalDecodedBadge: document.getElementById('total-decoded-badge'),
    btnClearFeed: document.getElementById('btn-clear-feed'),
    feedEmpty: document.getElementById('feed-empty'),
    feedList: document.getElementById('feed-list'),
  };

  // --- Accessibility Preferences ---
  function loadA11yPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || '{}');
      setLargeText(Boolean(saved.largeText), false);
      setHighContrast(Boolean(saved.highContrast), false);
    } catch {
      // Ignore corrupt localStorage
    }
  }

  function saveA11yPrefs() {
    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          largeText: document.documentElement.classList.contains('large-text'),
          highContrast: document.documentElement.classList.contains('high-contrast'),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function setLargeText(enabled, persist = true) {
    document.documentElement.classList.toggle('large-text', enabled);
    el.btnLargeText.setAttribute('aria-pressed', String(enabled));
    if (persist) saveA11yPrefs();
  }

  function setHighContrast(enabled, persist = true) {
    document.documentElement.classList.toggle('high-contrast', enabled);
    el.btnHighContrast.setAttribute('aria-pressed', String(enabled));
    if (persist) saveA11yPrefs();
  }

  // --- Alert Banner ---
  function showAlert(message) {
    const cleanMsg = typeof message === 'string' ? message.trim() : '';
    if (!cleanMsg) {
      hideAlert();
      return;
    }
    el.alertBannerText.textContent = cleanMsg;
    el.alertBanner.hidden = false;
    el.alertBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function hideAlert() {
    el.alertBanner.hidden = true;
    el.alertBannerText.textContent = '';
  }

  // --- API Key Drawer (sessionStorage) ---
  function getSessionKey() {
    return sessionStorage.getItem(SESSION_KEY_STORAGE) || '';
  }

  function hasAnyKey() {
    return Boolean(getSessionKey().trim() || serverHasKey);
  }

  function updateApiKeyUi() {
    const sessionKey = getSessionKey().trim();
    el.apiKeyInput.value = sessionKey;

    el.apiStatusDot.classList.remove('ready', 'missing');
    el.apiKeyBadge.classList.remove('status-ok', 'status-warn', 'status-neutral');

    if (sessionKey) {
      el.apiStatusDot.classList.add('ready');
      el.apiKeyBadge.classList.add('status-ok');
      el.apiKeyBadge.textContent = 'Session Key Active';
    } else if (serverHasKey) {
      el.apiStatusDot.classList.add('ready');
      el.apiKeyBadge.classList.add('status-ok');
      el.apiKeyBadge.textContent = 'Server Key Active';
    } else {
      el.apiStatusDot.classList.add('missing');
      el.apiKeyBadge.classList.add('status-warn');
      el.apiKeyBadge.textContent = 'No Key Set';
    }
  }

  function toggleDrawer(forceOpen) {
    const isOpen = typeof forceOpen === 'boolean' ? forceOpen : el.apiDrawer.hidden;
    el.apiDrawer.hidden = !isOpen;
    el.btnApiDrawer.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) {
      el.apiKeyInput.focus();
    }
  }

  async function fetchServerConfig() {
    try {
      const resp = await fetch('/api/config');
      if (resp.ok) {
        const data = await resp.json();
        serverHasKey = Boolean(data.hasServerKey);
      }
    } catch {
      serverHasKey = false;
    }
    updateApiKeyUi();
  }

  // --- Image Handling & SVG/Canvas Conversion ---
  function loadImageFromUrlAsPng(url, filename) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1400;
        let width = img.naturalWidth || 800;
        let height = img.naturalHeight || 600;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const pngDataUrl = canvas.toDataURL('image/png');
        resolve({
          data: pngDataUrl.split(',')[1],
          mimeType: 'image/png',
          previewUrl: url,
          filename,
        });
      };
      img.onerror = () => reject(new Error('Could not render image asset.'));
      img.src = url;
    });
  }

  function processUploadedFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      showAlert('Please select a valid image file (PNG, JPG, WebP, or SVG).');
      return;
    }
    hideAlert();

    const reader = new FileReader();
    reader.onload = async (e) => {
      const dataUrl = e.target.result;
      try {
        // Resize large camera photos or convert SVG to PNG cleanly for Gemini
        const processed = await loadImageFromUrlAsPng(dataUrl, file.name || 'civic-photo.png');
        if (file.type === 'image/jpeg') {
          // Re-encode JPEG photos as JPEG to keep size compact
          const img = new Image();
          img.onload = () => {
            const maxDim = 1400;
            let w = img.naturalWidth;
            let h = img.naturalHeight;
            if (w > maxDim || h > maxDim) {
              const s = Math.min(maxDim / w, maxDim / h);
              w = Math.round(w * s);
              h = Math.round(h * s);
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
            setSelectedImage({
              data: jpegUrl.split(',')[1],
              mimeType: 'image/jpeg',
              previewUrl: jpegUrl,
              filename: file.name || 'photo.jpg',
            });
          };
          img.src = dataUrl;
        } else {
          setSelectedImage({
            ...processed,
            previewUrl: dataUrl,
          });
        }
      } catch (err) {
        showAlert(err.message);
      }
    };
    reader.readAsDataURL(file);
  }

  function setSelectedImage(imgObj) {
    currentImage = imgObj;
    if (imgObj) {
      el.previewImg.src = imgObj.previewUrl;
      el.previewLabel.textContent = imgObj.filename;
      el.dropzoneEmpty.hidden = true;
      el.dropzonePreview.hidden = false;
    } else {
      el.previewImg.removeAttribute('src');
      el.previewLabel.textContent = '';
      el.dropzoneEmpty.hidden = false;
      el.dropzonePreview.hidden = true;
      el.photoInput.value = '';
      el.cameraFallbackInput.value = '';
    }
  }

  // --- Live Camera Capture ---
  async function openCamera() {
    hideAlert();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      el.cameraFallbackInput.click();
      return;
    }
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      el.cameraVideo.srcObject = cameraStream;
      el.cameraModal.hidden = false;
    } catch {
      // Fallback to native mobile camera picker if permission denied or desktop has no webcam
      el.cameraFallbackInput.click();
    }
  }

  function closeCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
    el.cameraVideo.srcObject = null;
    el.cameraModal.hidden = true;
  }

  function snapCameraPhoto() {
    if (!cameraStream) return;
    const video = el.cameraVideo;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setSelectedImage({
      data: dataUrl.split(',')[1],
      mimeType: 'image/jpeg',
      previewUrl: dataUrl,
      filename: `camera-capture-${Date.now()}.jpg`,
    });
    closeCamera();
  }

  // --- Voice Recording (Web Speech API + MediaRecorder Audio Fallback) ---
  function formatSeconds(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function setRecordedAudio(audioObj) {
    if (currentAudio?.url) {
      URL.revokeObjectURL(currentAudio.url);
    }
    currentAudio = audioObj;
    if (audioObj) {
      el.audioPlayback.src = audioObj.url;
      el.audioClipBar.hidden = false;
    } else {
      el.audioPlayback.removeAttribute('src');
      el.audioClipBar.hidden = true;
    }
  }

  async function startVoiceRecording() {
    hideAlert();
    isRecording = true;
    voiceSeconds = 0;
    el.btnVoiceRecord.setAttribute('aria-pressed', 'true');
    el.voiceBtnLabel.textContent = 'Stop Voice';
    el.voiceStatusBar.hidden = false;
    el.voiceTimer.textContent = '00:00';
    voiceTimerInterval = setInterval(() => {
      voiceSeconds += 1;
      el.voiceTimer.textContent = formatSeconds(voiceSeconds);
    }, 1000);

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    let speechStarted = false;

    if (SpeechRec) {
      try {
        speechRecognition = new SpeechRec();
        speechRecognition.lang = el.voiceLang.value || 'mr-IN';
        speechRecognition.interimResults = true;
        speechRecognition.continuous = true;

        const baseText = el.complaintText.value.trim();
        let finalTranscript = '';

        speechRecognition.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const part = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalTranscript += (finalTranscript ? ' ' : '') + part.trim();
            } else {
              interim += part;
            }
          }
          const combined = [baseText, finalTranscript, interim.trim()].filter(Boolean).join(' ');
          el.complaintText.value = combined;
        };

        speechRecognition.onerror = () => {
          // MediaRecorder fallback remains active if speech API errors
        };

        speechRecognition.start();
        speechStarted = true;
      } catch {
        speechStarted = false;
      }
    }

    // Also capture audio via MediaRecorder so browsers without SpeechRecognition (or offline speech) still send audio directly to Gemini
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
        mediaRecorder = new MediaRecorder(stream, { mimeType });
        mediaRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) audioChunks.push(e.data);
        };
        mediaRecorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          if (audioChunks.length > 0) {
            const blob = new Blob(audioChunks, { type: mimeType });
            const reader = new FileReader();
            reader.onloadend = () => {
              const dataUrl = reader.result;
              const url = URL.createObjectURL(blob);
              setRecordedAudio({
                data: String(dataUrl).split(',')[1],
                mimeType,
                url,
              });
            };
            reader.readAsDataURL(blob);
          }
        };
        mediaRecorder.start();
      } catch (err) {
        if (!speechStarted) {
          stopVoiceRecording();
          showAlert('Microphone access denied or unavailable. You can type your complaint in Marathi, Hindi, or English.');
        }
      }
    } else if (!speechStarted) {
      stopVoiceRecording();
      showAlert('Browser voice recording is unavailable here. Please type your complaint directly.');
    }
  }

  function stopVoiceRecording() {
    isRecording = false;
    el.btnVoiceRecord.setAttribute('aria-pressed', 'false');
    el.voiceBtnLabel.textContent = 'Voice Input';
    el.voiceStatusBar.hidden = true;
    clearInterval(voiceTimerInterval);

    if (speechRecognition) {
      try {
        speechRecognition.stop();
      } catch {
        // Ignore
      }
      speechRecognition = null;
    }

    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      try {
        mediaRecorder.stop();
      } catch {
        // Ignore
      }
    }
  }

  // --- Read Aloud (Web Speech Synthesis) ---
  function stopSpeech() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    el.btnReadAloud.setAttribute('aria-pressed', 'false');
    el.readAloudLabel.textContent = 'Read Aloud';
  }

  function toggleReadAloud() {
    if (!('speechSynthesis' in window)) {
      showAlert('Text-to-speech is not supported in this browser.');
      return;
    }
    if (el.btnReadAloud.getAttribute('aria-pressed') === 'true') {
      stopSpeech();
      return;
    }
    if (!currentResult) return;

    const text = currentResult.analysis.summaries[currentActiveLang] || '';
    if (!text) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const langMap = {
      english: 'en-IN',
      marathi: 'mr-IN',
      hindi: 'hi-IN',
    };
    const targetLang = langMap[currentActiveLang] || 'en-IN';
    utterance.lang = targetLang;
    utterance.rate = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.split('-')[0])) ||
      (currentActiveLang === 'marathi' ? voices.find((v) => v.lang.toLowerCase().startsWith('hi')) : null);

    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    utterance.onend = () => stopSpeech();
    utterance.onerror = () => stopSpeech();

    el.btnReadAloud.setAttribute('aria-pressed', 'true');
    el.readAloudLabel.textContent = 'Stop Reading';
    window.speechSynthesis.speak(utterance);
  }

  // --- Render Rich Output UI ---
  function switchSummaryLang(lang) {
    currentActiveLang = lang;
    stopSpeech();
    el.langTabs.forEach((tab) => {
      const active = tab.dataset.lang === lang;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    if (currentResult) {
      el.resSummaryText.textContent = currentResult.analysis.summaries[lang] || '';
    }
  }

  function renderImpactMeter(score) {
    el.resImpactScore.textContent = String(score);
    el.resImpactMeter.setAttribute('aria-valuenow', String(score));
    el.resImpactMeter.innerHTML = '';

    let levelClass = 'filled-low';
    let label = 'Low Impact';
    let pillStyle = 'background: var(--emerald-100); color: var(--emerald-700);';

    if (score >= 8) {
      levelClass = 'filled-high';
      label = 'Severe Accessibility Hazard';
      pillStyle = 'background: var(--red-100); color: var(--red-700);';
    } else if (score >= 4) {
      levelClass = 'filled-med';
      label = 'Moderate Accessibility Barrier';
      pillStyle = 'background: var(--amber-100); color: var(--amber-700);';
    }

    el.resImpactLabel.textContent = label;
    el.resImpactLabel.setAttribute('style', pillStyle);

    for (let i = 1; i <= 10; i += 1) {
      const seg = document.createElement('div');
      seg.className = 'meter-segment' + (i <= score ? ` ${levelClass}` : '');
      el.resImpactMeter.appendChild(seg);
    }
  }

  function updateShareLinks(analysis) {
    const letter = el.resGrievanceDraft.value;
    const toEmail = AUTHORITY_EMAILS[analysis.target_authority] || '';
    const subject = encodeURIComponent(`[CivicLens Pune] ${analysis.issue_title}`);
    const body = encodeURIComponent(letter);
    el.btnMailtoLetter.href = `mailto:${toEmail}?subject=${subject}&body=${body}`;

    const waText = encodeURIComponent(
      `*CivicLens Pune Report*\n*Issue:* ${analysis.issue_title}\n*Authority:* ${analysis.target_authority} (${analysis.department})\n*Urgency:* ${analysis.urgency} | *Accessibility Impact:* ${analysis.accessibility_impact_score}/10\n\n*Summary:* ${analysis.summaries.english}\n\n*Draft Letter:*\n${letter}`
    );
    el.btnWhatsappShare.href = `https://wa.me/?text=${waText}`;
  }

  function renderResult(payload, stationTag) {
    currentResult = { ...payload, stationTag: stationTag || payload.stationTag || '' };
    const { analysis, model, analyzedAt } = payload;

    el.resCategory.textContent = analysis.category;
    el.resUrgency.textContent = `${analysis.urgency} Urgency`;
    el.resUrgency.className = `badge badge-urgency-${analysis.urgency.toLowerCase()}`;

    if (currentResult.stationTag) {
      el.resStationTag.textContent = `📍 ${currentResult.stationTag}`;
      el.resStationTag.hidden = false;
    } else {
      el.resStationTag.hidden = true;
    }

    el.resTitle.textContent = analysis.issue_title;
    el.resAuthority.textContent = analysis.target_authority;
    el.resDepartment.textContent = analysis.department;

    switchSummaryLang('english');
    renderImpactMeter(analysis.accessibility_impact_score);

    el.resActionSteps.innerHTML = '';
    analysis.action_steps.forEach((step) => {
      const li = document.createElement('li');
      li.textContent = step;
      el.resActionSteps.appendChild(li);
    });

    el.resGrievanceDraft.value = analysis.grievance_draft;
    updateShareLinks(analysis);

    el.jsonTimestamp.textContent = `Model: ${model} · ${new Date(analyzedAt).toLocaleString('en-IN')}`;
    el.resRawJson.textContent = JSON.stringify(analysis, null, 2);

    el.resultsSection.hidden = false;
    el.resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // --- Recent Pune Reports Live Feed (localStorage) ---
  function loadReports() {
    try {
      const parsed = JSON.parse(localStorage.getItem(REPORTS_STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveReportToFeed(payload, stationTag) {
    const reports = loadReports();
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      stationTag: stationTag || 'Pune General',
      analyzedAt: payload.analyzedAt,
      model: payload.model,
      analysis: payload.analysis,
    };
    const updated = [entry, ...reports].slice(0, 20);
    try {
      localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore quota errors
    }
    renderFeed();
  }

  function renderFeed() {
    const reports = loadReports();
    el.totalDecodedBadge.textContent = `Total Issues Decoded: ${reports.length}`;
    el.btnClearFeed.hidden = reports.length === 0;

    if (reports.length === 0) {
      el.feedEmpty.hidden = false;
      el.feedList.hidden = true;
      el.feedList.innerHTML = '';
      return;
    }

    el.feedEmpty.hidden = true;
    el.feedList.hidden = false;
    el.feedList.innerHTML = '';

    reports.forEach((item) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'feed-item-btn';

      const urgencyClass = `badge badge-urgency-${(item.analysis.urgency || 'medium').toLowerCase()}`;
      const dateStr = new Date(item.analyzedAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });

      btn.innerHTML = `
        <div class="feed-item-top">
          <span class="badge badge-station">📍 ${escapeHtml(item.stationTag)}</span>
          <span class="${urgencyClass}">${escapeHtml(item.analysis.urgency)}</span>
        </div>
        <h3 class="feed-item-title">${escapeHtml(item.analysis.issue_title)}</h3>
        <div class="feed-item-meta">
          <span>${escapeHtml(item.analysis.target_authority)}</span>
          <span>·</span>
          <span>Impact ${item.analysis.accessibility_impact_score}/10</span>
          <span>·</span>
          <span>${escapeHtml(dateStr)}</span>
        </div>
      `;

      btn.addEventListener('click', () => {
        renderResult(
          {
            analysis: item.analysis,
            model: item.model || 'gemini-3.5-flash-lite',
            analyzedAt: item.analyzedAt,
          },
          item.stationTag
        );
      });

      li.appendChild(btn);
      el.feedList.appendChild(li);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  // --- API Call to /api/analyze ---
  async function analyzeCurrentInputs() {
    hideAlert();
    if (isRecording) stopVoiceRecording();

    const text = el.complaintText.value.trim();
    const station = el.stationSelect.value;

    if (!text && !currentImage && !currentAudio) {
      showAlert('Please upload/snap a photo, record/type a complaint, or click one of the 3 sample presets.');
      return;
    }

    if (!hasAnyKey()) {
      toggleDrawer(true);
      showAlert('Enter a Gemini API key in the top-right "API Key" drawer (or set GEMINI_API_KEY on the server) to analyze.');
      return;
    }

    el.btnAnalyze.disabled = true;
    el.loadingSection.hidden = false;
    el.resultsSection.hidden = true;
    el.loadingSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    try {
      const headers = { 'Content-Type': 'application/json' };
      const sessionKey = getSessionKey().trim();
      if (sessionKey) {
        headers['x-gemini-api-key'] = sessionKey;
      }

      const body = {
        text,
        station,
        image: currentImage ? { data: currentImage.data, mimeType: currentImage.mimeType } : null,
        audio: currentAudio ? { data: currentAudio.data, mimeType: currentAudio.mimeType } : null,
      };

      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || `Server error (${resp.status})`);
      }

      renderResult(data, station);
      saveReportToFeed(data, station);
    } catch (err) {
      showAlert(err.message || 'Analysis failed. Please check your Gemini API key and try again.');
    } finally {
      el.btnAnalyze.disabled = false;
      el.loadingSection.hidden = true;
    }
  }

  // --- One-Click Sample Loader ---
  async function handleSampleClick(sampleId) {
    const sample = SAMPLES[sampleId];
    if (!sample) return;
    hideAlert();
    setRecordedAudio(null);

    el.complaintText.value = sample.text;
    el.stationSelect.value = sample.station;

    try {
      const imgObj = await loadImageFromUrlAsPng(sample.svgPath, sample.filename);
      setSelectedImage(imgObj);
    } catch (err) {
      showAlert(err.message);
      return;
    }

    if (hasAnyKey()) {
      await analyzeCurrentInputs();
    } else {
      toggleDrawer(true);
      showAlert('Sample loaded! Enter your Gemini API key in the top-right "API Key" drawer, then click "Analyze with Gemini".');
    }
  }

  // --- Event Listeners ---
  el.btnLargeText.addEventListener('click', () => {
    const next = !document.documentElement.classList.contains('large-text');
    setLargeText(next);
  });

  el.btnHighContrast.addEventListener('click', () => {
    const next = !document.documentElement.classList.contains('high-contrast');
    setHighContrast(next);
  });

  el.btnApiDrawer.addEventListener('click', () => toggleDrawer());
  el.btnCloseDrawer.addEventListener('click', () => toggleDrawer(false));
  el.btnDismissAlert.addEventListener('click', hideAlert);

  el.btnToggleKeyVis.addEventListener('click', () => {
    const isPassword = el.apiKeyInput.type === 'password';
    el.apiKeyInput.type = isPassword ? 'text' : 'password';
    el.btnToggleKeyVis.textContent = isPassword ? 'Hide' : 'Show';
  });

  el.apiKeyForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = el.apiKeyInput.value.trim();
    if (val) {
      sessionStorage.setItem(SESSION_KEY_STORAGE, val);
    } else {
      sessionStorage.removeItem(SESSION_KEY_STORAGE);
    }
    updateApiKeyUi();
    hideAlert();
    toggleDrawer(false);
  });

  el.btnClearKey.addEventListener('click', () => {
    sessionStorage.removeItem(SESSION_KEY_STORAGE);
    el.apiKeyInput.value = '';
    updateApiKeyUi();
  });

  // Sample Preset Buttons
  document.querySelectorAll('.sample-card').forEach((btn) => {
    btn.addEventListener('click', () => handleSampleClick(btn.dataset.sample));
  });

  // Photo Dropzone & Camera
  el.btnBrowsePhoto.addEventListener('click', (e) => {
    e.stopPropagation();
    el.photoInput.click();
  });

  el.btnOpenCamera.addEventListener('click', (e) => {
    e.stopPropagation();
    openCamera();
  });

  el.dropzone.addEventListener('click', (e) => {
    if (e.target === el.dropzone || el.dropzoneEmpty.contains(e.target)) {
      if (!e.target.closest('button')) {
        el.photoInput.click();
      }
    }
  });

  el.dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      el.photoInput.click();
    }
  });

  el.dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.dropzone.classList.add('drag-over');
  });

  el.dropzone.addEventListener('dragleave', () => {
    el.dropzone.classList.remove('drag-over');
  });

  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.dropzone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) processUploadedFile(file);
  });

  el.photoInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) processUploadedFile(file);
  });

  el.cameraFallbackInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) processUploadedFile(file);
  });

  el.btnRemovePhoto.addEventListener('click', (e) => {
    e.stopPropagation();
    setSelectedImage(null);
  });

  el.btnCloseCamera.addEventListener('click', closeCamera);
  el.btnCancelCamera.addEventListener('click', closeCamera);
  el.btnSnapPhoto.addEventListener('click', snapCameraPhoto);

  // Voice Input
  el.btnVoiceRecord.addEventListener('click', () => {
    if (isRecording) {
      stopVoiceRecording();
    } else {
      startVoiceRecording();
    }
  });

  el.btnRemoveAudio.addEventListener('click', () => setRecordedAudio(null));

  // Form Submit & Clear
  el.analyzeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    analyzeCurrentInputs();
  });

  el.btnClearForm.addEventListener('click', () => {
    if (isRecording) stopVoiceRecording();
    setSelectedImage(null);
    setRecordedAudio(null);
    el.complaintText.value = '';
    el.stationSelect.value = '';
    hideAlert();
  });

  // Output Interactions
  el.langTabs.forEach((tab) => {
    tab.addEventListener('click', () => switchSummaryLang(tab.dataset.lang));
  });

  el.btnReadAloud.addEventListener('click', toggleReadAloud);

  el.resGrievanceDraft.addEventListener('input', () => {
    if (currentResult) {
      updateShareLinks(currentResult.analysis);
    }
  });

  el.btnCopyLetter.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(el.resGrievanceDraft.value);
      const prev = el.btnCopyLetter.textContent;
      el.btnCopyLetter.textContent = 'Copied!';
      setTimeout(() => {
        el.btnCopyLetter.textContent = prev;
      }, 1800);
    } catch {
      el.resGrievanceDraft.select();
    }
  });

  el.btnCopyJson.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(el.resRawJson.textContent);
      const prev = el.btnCopyJson.textContent;
      el.btnCopyJson.textContent = 'Copied!';
      setTimeout(() => {
        el.btnCopyJson.textContent = prev;
      }, 1800);
    } catch {
      // Ignore
    }
  });

  el.btnClearFeed.addEventListener('click', () => {
    localStorage.removeItem(REPORTS_STORAGE_KEY);
    renderFeed();
  });

  // Initialize
  hideAlert();
  loadA11yPrefs();
  fetchServerConfig();
  renderFeed();
})();
