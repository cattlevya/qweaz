(function () {
  'use strict';

  const MODE_LABELS = {
    attempt: 'Attempt',
    review: 'Review',
    summary: 'Summary',
    generic: 'Quiz'
  };

  let activeTabId = null;
  let detectedData = null;
  let parsedInput = { ok: false, count: 0, answers: {}, formatDetected: 'none', error: '' };
  let isFillRunning = false;

  const els = {
    tabCaptureBtn: document.getElementById('tabCaptureBtn'),
    tabInputBtn: document.getElementById('tabInputBtn'),
    capturePanel: document.getElementById('capturePanel'),
    inputPanel: document.getElementById('inputPanel'),
    detectLoading: document.getElementById('detectLoading'),
    detectError: document.getElementById('detectError'),
    detectSuccess: document.getElementById('detectSuccess'),
    quizModeBadge: document.getElementById('quizModeBadge'),
    quizTitle: document.getElementById('quizTitle'),
    courseName: document.getElementById('courseName'),
    statPages: document.getElementById('statPages'),
    statQuestions: document.getElementById('statQuestions'),
    statPerPage: document.getElementById('statPerPage'),
    sequentialNotice: document.getElementById('sequentialNotice'),
    lockedCountText: document.getElementById('lockedCountText'),
    optIncludeImages: document.getElementById('optIncludeImages'),
    optPageFrom: document.getElementById('optPageFrom'),
    optPageTo: document.getElementById('optPageTo'),
    optSpeed: document.getElementById('optSpeed'),
    progressCard: document.getElementById('progressCard'),
    progressText: document.getElementById('progressText'),
    progressCount: document.getElementById('progressCount'),
    progressBar: document.getElementById('progressBar'),
    collectedInfo: document.getElementById('collectedInfo'),
    btnAbort: document.getElementById('btnAbort'),
    scanFeedback: document.getElementById('scanFeedback'),
    btnScanList: document.getElementById('btnScanList'),
    btnScanSs: document.getElementById('btnScanSs'),
    btnOpenLatest: document.getElementById('btnOpenLatest'),
    inputModeNotice: document.getElementById('inputModeNotice'),
    inputAnswersText: document.getElementById('inputAnswersText'),
    btnClearInput: document.getElementById('btnClearInput'),
    inputParseStatus: document.getElementById('inputParseStatus'),
    optAutoAdvance: document.getElementById('optAutoAdvance'),
    fillProgressCard: document.getElementById('fillProgressCard'),
    fillProgressText: document.getElementById('fillProgressText'),
    fillProgressCount: document.getElementById('fillProgressCount'),
    fillProgressBar: document.getElementById('fillProgressBar'),
    fillPagesInfo: document.getElementById('fillPagesInfo'),
    btnAbortFill: document.getElementById('btnAbortFill'),
    fillFeedback: document.getElementById('fillFeedback'),
    btnStartFill: document.getElementById('btnStartFill')
  };

  function switchTab(tabName, moveFocus = false) {
    const isInput = tabName === 'input';
    els.tabCaptureBtn.classList.toggle('active', !isInput);
    els.tabCaptureBtn.setAttribute('aria-selected', String(!isInput));
    els.tabCaptureBtn.tabIndex = isInput ? -1 : 0;

    els.tabInputBtn.classList.toggle('active', isInput);
    els.tabInputBtn.setAttribute('aria-selected', String(isInput));
    els.tabInputBtn.tabIndex = isInput ? 0 : -1;

    els.capturePanel.classList.toggle('hidden', isInput);
    els.inputPanel.classList.toggle('hidden', !isInput);
    if (moveFocus) {
      (isInput ? els.tabInputBtn : els.tabCaptureBtn).focus();
    }
    chrome.storage.local.set({ eldiruActivePopupTab: tabName }).catch(() => {});
  }

  function isFillSupportedOnCurrentPage() {
    if (!detectedData || !detectedData.isQuizPage) return false;
    if (detectedData.mode === 'attempt') return true;
    return detectedData.mode === 'generic' && detectedData.currentPageQuestionCount > 0;
  }

  function updateInputModeAvailability() {
    if (!detectedData) {
      els.inputModeNotice.classList.add('hidden');
      els.btnStartFill.disabled = true;
      return;
    }

    if (!isFillSupportedOnCurrentPage()) {
      els.inputModeNotice.textContent =
        'Mode Input aktif saat Anda membuka halaman pengerjaan quiz (attempt.php).';
      els.inputModeNotice.classList.remove('hidden');
      els.btnStartFill.disabled = true;
      return;
    }

    els.inputModeNotice.classList.add('hidden');
    els.btnStartFill.disabled = isFillRunning || !parsedInput.ok || parsedInput.count === 0;
  }

  function refreshParsedInputPreview() {
    const raw = els.inputAnswersText.value;
    if (!raw.trim()) {
      parsedInput = { ok: false, count: 0, answers: {}, formatDetected: 'none', error: '' };
      els.inputParseStatus.textContent = 'Belum ada jawaban yang ditempel.';
      els.inputParseStatus.className = 'parse-status';
      updateInputModeAvailability();
      return;
    }

    parsedInput = globalThis.EldiruUtils.parseAnswerInput(raw);
    if (parsedInput.ok && parsedInput.count > 0) {
      els.inputParseStatus.textContent = `${parsedInput.count} jawaban terdeteksi (format ${parsedInput.formatDetected}).`;
      els.inputParseStatus.className = 'parse-status is-valid';
    } else {
      els.inputParseStatus.textContent = parsedInput.error || 'Format jawaban belum dikenali.';
      els.inputParseStatus.className = 'parse-status is-invalid';
    }
    updateInputModeAvailability();
  }

  function showDetectError(msg) {
    els.detectLoading.classList.add('hidden');
    els.detectSuccess.classList.add('hidden');
    els.detectError.textContent = msg;
    els.detectError.classList.remove('hidden');
    els.btnScanList.disabled = true;
    els.btnScanSs.disabled = true;
    detectedData = { isQuizPage: false, mode: 'none' };
    updateInputModeAvailability();
  }

  function showDetectSuccess(data) {
    detectedData = data;
    els.detectLoading.classList.add('hidden');
    els.detectError.classList.add('hidden');
    els.detectSuccess.classList.remove('hidden');

    els.quizModeBadge.textContent = MODE_LABELS[data.mode] || 'Quiz';
    els.quizTitle.textContent = data.quizTitle || 'Quiz Eldiru';

    if (data.courseName) {
      els.courseName.textContent = data.courseName;
      els.courseName.classList.remove('hidden');
    } else {
      els.courseName.classList.add('hidden');
    }

    const pageCount = Array.isArray(data.pages) ? data.pages.length : 0;
    const totalQ = data.totalNavQuestions || data.currentPageQuestionCount || 0;
    const perPage = data.estimatedPerPage || 0;

    els.statPages.textContent = String(pageCount);
    els.statQuestions.textContent = String(totalQ);
    els.statPerPage.textContent = String(perPage);

    if (pageCount > 0) {
      els.optPageFrom.max = String(pageCount);
      els.optPageTo.max = String(pageCount);
    }

    if (data.isSequential && data.lockedQuestionCount > 0) {
      els.lockedCountText.textContent = String(data.lockedQuestionCount);
      els.sequentialNotice.classList.remove('hidden');
    } else {
      els.sequentialNotice.classList.add('hidden');
    }

    const canScan = pageCount > 0 || data.currentPageQuestionCount > 0;
    els.btnScanList.disabled = !canScan;
    els.btnScanSs.disabled = !canScan;
    updateInputModeAvailability();
  }

  function setScanningButtons(isRunning) {
    const canScan = Boolean(
      detectedData &&
        detectedData.isQuizPage &&
        ((detectedData.pages && detectedData.pages.length > 0) || detectedData.currentPageQuestionCount > 0)
    );
    els.btnScanList.disabled = isRunning || !canScan;
    els.btnScanSs.disabled = isRunning || !canScan;
  }

  function renderScanState(scan) {
    if (!scan) return;

    if (scan.status === 'running') {
      els.progressCard.classList.remove('hidden');
      els.scanFeedback.classList.add('hidden');
      els.progressText.textContent = scan.statusText || 'Memindai halaman...';
      const total = scan.total || 0;
      const current = scan.current || 0;
      els.progressCount.textContent = total > 0 ? `${current}/${total}` : '...';
      const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 8;
      els.progressBar.style.width = `${pct}%`;
      els.collectedInfo.textContent = `${scan.collectedCount || 0} soal terkumpul`;
      setScanningButtons(true);
      return;
    }

    els.progressCard.classList.add('hidden');
    setScanningButtons(false);

    if (scan.status === 'error') {
      els.scanFeedback.textContent = scan.error || 'Terjadi kesalahan saat scan.';
      els.scanFeedback.className = 'notice notice-error';
    } else if (scan.status === 'aborted') {
      els.scanFeedback.textContent = 'Pemindaian dibatalkan.';
      els.scanFeedback.className = 'notice notice-warning';
    } else if (scan.status === 'done') {
      els.scanFeedback.textContent = scan.statusText || 'Scan selesai. Tab hasil telah dibuka.';
      els.scanFeedback.className = 'notice notice-info';
      els.btnOpenLatest.classList.remove('hidden');
    } else {
      els.scanFeedback.classList.add('hidden');
    }
  }

  function renderFillState(fill) {
    if (!fill) return;
    isFillRunning = fill.status === 'running';

    if (fill.status === 'running') {
      els.fillProgressCard.classList.remove('hidden');
      els.fillFeedback.classList.add('hidden');
      els.fillProgressText.textContent = fill.statusText || 'Mengisi jawaban...';
      const filledCount = fill.filledQnos?.length || 0;
      const total = fill.totalAnswers || 0;
      els.fillProgressCount.textContent = total > 0 ? `${filledCount}/${total}` : '...';
      const pct = total > 0 ? Math.min(100, Math.max(8, Math.round((filledCount / total) * 100))) : 10;
      els.fillProgressBar.style.width = `${pct}%`;
      els.fillPagesInfo.textContent = `${fill.pagesProcessed || 0} halaman diproses`;
      updateInputModeAvailability();
      return;
    }

    els.fillProgressCard.classList.add('hidden');
    updateInputModeAvailability();

    if (fill.status === 'error') {
      els.fillFeedback.textContent = fill.error || 'Terjadi kesalahan saat mengisi jawaban.';
      els.fillFeedback.className = 'notice notice-error';
    } else if (fill.status === 'aborted') {
      els.fillFeedback.textContent = fill.statusText || 'Pengisian jawaban dihentikan.';
      els.fillFeedback.className = 'notice notice-warning';
    } else if (fill.status === 'done') {
      let msg = fill.statusText || 'Pengisian selesai.';
      if (Array.isArray(fill.failedItems) && fill.failedItems.length > 0) {
        const failedNums = fill.failedItems.map((f) => f.qno).join(', ');
        msg += ` (Tidak cocok di soal: ${failedNums})`;
      }
      els.fillFeedback.textContent = msg;
      els.fillFeedback.className = 'notice notice-info';
    } else {
      els.fillFeedback.classList.add('hidden');
    }
  }

  async function loadPreferences() {
    try {
      const stored = await chrome.storage.local.get([
        'eldiruPopupPrefs',
        'eldiruInputDraft',
        'eldiruActivePopupTab'
      ]);
      const prefs = stored?.eldiruPopupPrefs;
      if (prefs) {
        if (typeof prefs.includeImages === 'boolean') {
          els.optIncludeImages.checked = prefs.includeImages;
        }
        if (prefs.delayMs) {
          els.optSpeed.value = String(prefs.delayMs);
        }
        if (typeof prefs.autoAdvance === 'boolean') {
          els.optAutoAdvance.checked = prefs.autoAdvance;
        }
      }
      if (typeof stored?.eldiruInputDraft === 'string' && stored.eldiruInputDraft) {
        els.inputAnswersText.value = stored.eldiruInputDraft;
      }
      if (stored?.eldiruActivePopupTab === 'input') {
        switchTab('input');
      }
    } catch (_) {
      // Ignore missing local preference keys
    }
  }

  function savePreferences() {
    chrome.storage.local.set({
      eldiruPopupPrefs: {
        includeImages: els.optIncludeImages.checked,
        delayMs: Number(els.optSpeed.value) || 200,
        autoAdvance: els.optAutoAdvance.checked
      }
    }).catch(() => {});
  }

  async function startScan(autoAction) {
    if (!activeTabId) return;
    savePreferences();

    const rawFrom = els.optPageFrom.value.trim();
    const rawTo = els.optPageTo.value.trim();
    const pageFrom = rawFrom ? parseInt(rawFrom, 10) : null;
    const pageTo = rawTo ? parseInt(rawTo, 10) : null;

    if (pageFrom && pageTo && pageFrom > pageTo) {
      els.scanFeedback.textContent = 'Rentang halaman tidak valid: "Dari hal." lebih besar dari "Sampai hal."';
      els.scanFeedback.className = 'notice notice-error';
      return;
    }

    els.scanFeedback.classList.add('hidden');
    setScanningButtons(true);

    const res = await chrome.runtime.sendMessage({
      type: 'BG_START_SCAN',
      tabId: activeTabId,
      autoAction,
      options: {
        includeImages: els.optIncludeImages.checked,
        useShowAllOnReview: true,
        delayMs: Number(els.optSpeed.value) || 200,
        pageFrom,
        pageTo
      }
    });

    if (!res?.ok) {
      setScanningButtons(false);
      els.scanFeedback.textContent = res?.error || 'Gagal memulai scan.';
      els.scanFeedback.className = 'notice notice-error';
    }
  }

  async function startFill() {
    if (!activeTabId || !parsedInput.ok || parsedInput.count === 0) return;
    savePreferences();
    els.fillFeedback.classList.add('hidden');
    isFillRunning = true;
    updateInputModeAvailability();

    const res = await chrome.runtime.sendMessage({
      type: 'BG_START_FILL',
      tabId: activeTabId,
      answers: parsedInput.answers,
      autoAdvance: els.optAutoAdvance.checked,
      delayMs: 500
    });

    if (!res?.ok) {
      isFillRunning = false;
      updateInputModeAvailability();
      els.fillFeedback.textContent = res?.error || 'Gagal memulai Mode Input.';
      els.fillFeedback.className = 'notice notice-error';
    }
  }

  function handleTabKeydown(e) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const targetTab = e.currentTarget === els.tabCaptureBtn ? 'input' : 'capture';
      switchTab(targetTab, true);
    }
  }

  async function init() {
    await loadPreferences();
    refreshParsedInputPreview();

    els.tabCaptureBtn.addEventListener('click', () => switchTab('capture'));
    els.tabInputBtn.addEventListener('click', () => switchTab('input'));
    els.tabCaptureBtn.addEventListener('keydown', handleTabKeydown);
    els.tabInputBtn.addEventListener('keydown', handleTabKeydown);

    els.optIncludeImages.addEventListener('change', savePreferences);
    els.optSpeed.addEventListener('change', savePreferences);
    els.optAutoAdvance.addEventListener('change', savePreferences);

    els.inputAnswersText.addEventListener('input', () => {
      chrome.storage.local.set({ eldiruInputDraft: els.inputAnswersText.value }).catch(() => {});
      refreshParsedInputPreview();
    });

    els.btnClearInput.addEventListener('click', () => {
      els.inputAnswersText.value = '';
      chrome.storage.local.remove(['eldiruInputDraft']).catch(() => {});
      els.fillFeedback.classList.add('hidden');
      refreshParsedInputPreview();
      els.inputAnswersText.focus();
    });

    els.btnScanList.addEventListener('click', () => startScan('view'));
    els.btnScanSs.addEventListener('click', () => startScan('ss'));
    els.btnAbort.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'BG_ABORT_SCAN' }).catch(() => {});
    });
    els.btnOpenLatest.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'BG_OPEN_VIEWER', autoSs: false }).catch(() => {});
    });

    els.btnStartFill.addEventListener('click', startFill);
    els.btnAbortFill.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'BG_ABORT_FILL' }).catch(() => {});
    });

    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === 'POPUP_SCAN_UPDATE') {
        renderScanState(message.scan);
      } else if (message?.type === 'POPUP_FILL_UPDATE') {
        renderFillState(message.fill);
      }
    });

    const [stateRes, fillStateRes] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'BG_GET_SCAN_STATE' }).catch(() => null),
      chrome.runtime.sendMessage({ type: 'BG_GET_FILL_STATE' }).catch(() => null)
    ]);

    if (stateRes?.ok) {
      if (stateRes.hasLatestScan) {
        els.btnOpenLatest.classList.remove('hidden');
        if (stateRes.latestSummary?.quizTitle) {
          els.btnOpenLatest.textContent = `Buka Hasil Terakhir (${stateRes.latestSummary.totalQuestions} soal)`;
        }
      }
      if (stateRes.scan && stateRes.scan.status === 'running') {
        renderScanState(stateRes.scan);
      }
    }

    if (fillStateRes?.ok && fillStateRes.fill && fillStateRes.fill.status === 'running') {
      switchTab('input');
      renderFillState(fillStateRes.fill);
    }

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab || !tab.id) {
      showDetectError('Tidak ada tab aktif yang ditemukan. Buka tab quiz Eldiru lalu buka kembali ekstensi.');
      return;
    }
    activeTabId = tab.id;

    const url = tab.url || '';
    if (
      url.startsWith('chrome://') ||
      url.startsWith('edge://') ||
      url.startsWith('chrome-extension://') ||
      url.startsWith('about:')
    ) {
      showDetectError('Halaman sistem browser tidak didukung. Buka halaman quiz Eldiru lalu klik ikon ekstensi.');
      return;
    }

    const detectRes = await chrome.runtime.sendMessage({
      type: 'BG_DETECT_TAB',
      tabId: activeTabId
    }).catch((err) => ({ ok: false, error: err?.message }));

    if (!detectRes?.ok) {
      showDetectError(detectRes?.error || 'Gagal membaca halaman aktif. Muat ulang tab Eldiru lalu coba lagi.');
      return;
    }

    const data = detectRes.data;
    if (!data?.isQuizPage) {
      showDetectError(
        'Halaman ini bukan halaman quiz Eldiru/Moodle. Buka halaman pengerjaan (attempt), review, atau ringkasan quiz.'
      );
      return;
    }

    showDetectSuccess(data);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
