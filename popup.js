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
  let copyMdTimer = null;

  const els = {
    tabCaptureBtn: document.getElementById('tabCaptureBtn'),
    tabInputBtn: document.getElementById('tabInputBtn'),
    capturePanel: document.getElementById('capturePanel'),
    inputPanel: document.getElementById('inputPanel'),
    statusLoading: document.getElementById('statusLoading'),
    statusMessage: document.getElementById('statusMessage'),
    statusReady: document.getElementById('statusReady'),
    quizTitle: document.getElementById('quizTitle'),
    statusStats: document.getElementById('statusStats'),
    quizModeChip: document.getElementById('quizModeChip'),
    captureCountChip: document.getElementById('captureCountChip'),
    optDownloadSs: document.getElementById('optDownloadSs'),
    sequentialNotice: document.getElementById('sequentialNotice'),
    lockedCountText: document.getElementById('lockedCountText'),
    progressCard: document.getElementById('progressCard'),
    progressText: document.getElementById('progressText'),
    progressCount: document.getElementById('progressCount'),
    progressBar: document.getElementById('progressBar'),
    collectedInfo: document.getElementById('collectedInfo'),
    btnAbort: document.getElementById('btnAbort'),
    scanFeedback: document.getElementById('scanFeedback'),
    btnStartScan: document.getElementById('btnStartScan'),
    resultActions: document.getElementById('resultActions'),
    btnCopyMd: document.getElementById('btnCopyMd'),
    btnOpenLatest: document.getElementById('btnOpenLatest'),
    inputAnswersText: document.getElementById('inputAnswersText'),
    btnClearInput: document.getElementById('btnClearInput'),
    inputParseStatus: document.getElementById('inputParseStatus'),
    inputCountChip: document.getElementById('inputCountChip'),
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

  function updateInputButtonState() {
    els.btnStartFill.disabled =
      !isFillSupportedOnCurrentPage() ||
      isFillRunning ||
      !parsedInput.ok ||
      parsedInput.count === 0;
  }

  function refreshParsedInputPreview() {
    const raw = els.inputAnswersText.value;
    if (!raw.trim()) {
      parsedInput = { ok: false, count: 0, answers: {}, formatDetected: 'none', error: '' };
      els.inputParseStatus.textContent = 'Tempel jawaban AI di atas.';
      els.inputParseStatus.className = 'parse-status';
      els.inputCountChip.textContent = '0 jawaban';
      updateInputButtonState();
      return;
    }

    parsedInput = globalThis.EldiruUtils.parseAnswerInput(raw);
    if (parsedInput.ok && parsedInput.count > 0) {
      els.inputParseStatus.textContent = `Format ${parsedInput.formatDetected} valid`;
      els.inputParseStatus.className = 'parse-status is-valid';
      els.inputCountChip.textContent = `${parsedInput.count} jawaban`;
    } else {
      els.inputParseStatus.textContent = parsedInput.error || 'Format jawaban belum dikenali.';
      els.inputParseStatus.className = 'parse-status is-invalid';
      els.inputCountChip.textContent = '0 jawaban';
    }
    updateInputButtonState();
  }

  function showStatusMessage(msg) {
    els.statusLoading.classList.add('hidden');
    els.statusReady.classList.add('hidden');
    els.statusMessage.textContent = msg;
    els.statusMessage.classList.remove('hidden');
    els.captureCountChip.textContent = 'Siap';
    els.btnStartScan.disabled = true;
    detectedData = { isQuizPage: false, mode: 'none' };
    updateInputButtonState();
  }

  function showStatusReady(data) {
    detectedData = data;
    els.statusLoading.classList.add('hidden');
    els.statusMessage.classList.add('hidden');
    els.statusReady.classList.remove('hidden');

    const pageCount = Array.isArray(data.pages) ? data.pages.length : 0;
    const totalQ = data.totalNavQuestions || data.currentPageQuestionCount || 0;

    els.quizTitle.textContent = data.quizTitle || 'Quiz Eldiru';
    els.statusStats.textContent = `${pageCount} hal, ${totalQ} soal`;
    els.quizModeChip.textContent = MODE_LABELS[data.mode] || 'Quiz';
    els.captureCountChip.textContent = totalQ > 0 ? `${totalQ} soal` : 'Siap';

    if (data.isSequential && data.lockedQuestionCount > 0) {
      els.lockedCountText.textContent = String(data.lockedQuestionCount);
      els.sequentialNotice.classList.remove('hidden');
    } else {
      els.sequentialNotice.classList.add('hidden');
    }

    const canScan = pageCount > 0 || data.currentPageQuestionCount > 0;
    els.btnStartScan.disabled = !canScan;
    updateInputButtonState();
  }

  function setScanButtonState(isRunning) {
    const canScan = Boolean(
      detectedData &&
        detectedData.isQuizPage &&
        ((detectedData.pages && detectedData.pages.length > 0) || detectedData.currentPageQuestionCount > 0)
    );
    els.btnStartScan.disabled = isRunning || !canScan;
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
      setScanButtonState(true);
      return;
    }

    els.progressCard.classList.add('hidden');
    setScanButtonState(false);

    if (scan.status === 'error') {
      els.scanFeedback.textContent = scan.error || 'Terjadi kesalahan saat scan.';
      els.scanFeedback.className = 'feedback-bar feedback-error';
    } else if (scan.status === 'aborted') {
      els.scanFeedback.textContent = 'Pemindaian dibatalkan.';
      els.scanFeedback.className = 'feedback-bar feedback-warn';
    } else if (scan.status === 'done') {
      els.scanFeedback.textContent = scan.statusText || 'Selesai. Salin MD atau lihat detail.';
      els.scanFeedback.className = 'feedback-bar feedback-info';
      els.btnOpenLatest.textContent = scan.collectedCount
        ? `Lihat Detail (${scan.collectedCount})`
        : 'Lihat Detail';
      els.resultActions.classList.remove('hidden');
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
      updateInputButtonState();
      return;
    }

    els.fillProgressCard.classList.add('hidden');
    updateInputButtonState();

    if (fill.status === 'error') {
      els.fillFeedback.textContent = fill.error || 'Terjadi kesalahan saat mengisi jawaban.';
      els.fillFeedback.className = 'feedback-bar feedback-error';
    } else if (fill.status === 'aborted') {
      els.fillFeedback.textContent = fill.statusText || 'Pengisian jawaban dihentikan.';
      els.fillFeedback.className = 'feedback-bar feedback-warn';
    } else if (fill.status === 'done') {
      let msg = fill.statusText || 'Pengisian selesai.';
      if (Array.isArray(fill.failedItems) && fill.failedItems.length > 0) {
        const failedNums = fill.failedItems.map((f) => f.qno).join(', ');
        msg += ` (Tidak cocok di soal: ${failedNums})`;
      }
      els.fillFeedback.textContent = msg;
      els.fillFeedback.className = 'feedback-bar feedback-info';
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
        if (typeof prefs.downloadSs === 'boolean') {
          els.optDownloadSs.checked = prefs.downloadSs;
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
        downloadSs: els.optDownloadSs.checked,
        autoAdvance: els.optAutoAdvance.checked
      }
    }).catch(() => {});
  }

  async function startScan() {
    if (!activeTabId) return;
    savePreferences();

    els.scanFeedback.classList.add('hidden');
    setScanButtonState(true);

    const autoAction = els.optDownloadSs.checked ? 'ss' : 'view';
    const res = await chrome.runtime.sendMessage({
      type: 'BG_START_SCAN',
      tabId: activeTabId,
      autoAction,
      options: {
        includeImages: true,
        useShowAllOnReview: true,
        delayMs: 200,
        pageFrom: null,
        pageTo: null
      }
    });

    if (!res?.ok) {
      setScanButtonState(false);
      els.scanFeedback.textContent = res?.error || 'Gagal memulai scan.';
      els.scanFeedback.className = 'feedback-bar feedback-error';
    }
  }

  async function copyLatestMarkdown() {
    els.btnCopyMd.disabled = true;
    try {
      const stored = await chrome.storage.local.get(['eldiruLatestScan']);
      const latest = stored?.eldiruLatestScan;
      if (!latest || !Array.isArray(latest.questions) || latest.questions.length === 0) {
        els.scanFeedback.textContent = 'Belum ada hasil soal tersimpan. Klik Ambil Semua Soal dahulu.';
        els.scanFeedback.className = 'feedback-bar feedback-warn';
        return;
      }

      const md = globalThis.EldiruUtils.formatAsMarkdown(latest, { includeInputPrompt: true });
      await navigator.clipboard.writeText(md);

      els.btnCopyMd.textContent = 'Tersalin!';
      if (copyMdTimer) clearTimeout(copyMdTimer);
      copyMdTimer = setTimeout(() => {
        els.btnCopyMd.textContent = 'Copy MD';
      }, 1800);

      els.scanFeedback.textContent = `Markdown (${latest.questions.length} soal) berhasil disalin.`;
      els.scanFeedback.className = 'feedback-bar feedback-info';
    } catch (err) {
      els.scanFeedback.textContent = `Gagal menyalin Markdown: ${err?.message || 'Clipboard tidak tersedia.'}`;
      els.scanFeedback.className = 'feedback-bar feedback-error';
    } finally {
      els.btnCopyMd.disabled = false;
    }
  }

  async function startFill() {
    if (!activeTabId || !parsedInput.ok || parsedInput.count === 0) return;
    savePreferences();
    els.fillFeedback.classList.add('hidden');
    isFillRunning = true;
    updateInputButtonState();

    const res = await chrome.runtime.sendMessage({
      type: 'BG_START_FILL',
      tabId: activeTabId,
      answers: parsedInput.answers,
      autoAdvance: els.optAutoAdvance.checked,
      delayMs: 500
    });

    if (!res?.ok) {
      isFillRunning = false;
      updateInputButtonState();
      els.fillFeedback.textContent = res?.error || 'Gagal memulai Mode Input.';
      els.fillFeedback.className = 'feedback-bar feedback-error';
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

    els.optDownloadSs.addEventListener('change', savePreferences);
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

    els.btnStartScan.addEventListener('click', startScan);
    els.btnAbort.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'BG_ABORT_SCAN' }).catch(() => {});
    });
    els.btnCopyMd.addEventListener('click', copyLatestMarkdown);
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
        els.resultActions.classList.remove('hidden');
        els.btnOpenLatest.textContent = stateRes.latestSummary?.totalQuestions
          ? `Lihat Detail (${stateRes.latestSummary.totalQuestions})`
          : 'Lihat Detail';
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
      showStatusMessage('Buka halaman quiz Eldiru (attempt / review) untuk mulai.');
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
      showStatusMessage('Buka halaman quiz Eldiru (attempt / review) untuk mulai.');
      return;
    }

    const detectRes = await chrome.runtime.sendMessage({
      type: 'BG_DETECT_TAB',
      tabId: activeTabId
    }).catch((err) => ({ ok: false, error: err?.message }));

    if (!detectRes?.ok) {
      showStatusMessage(detectRes?.error || 'Muat ulang tab Eldiru lalu buka kembali ekstensi.');
      return;
    }

    const data = detectRes.data;
    if (!data?.isQuizPage) {
      showStatusMessage('Buka halaman quiz Eldiru (attempt / review) untuk mulai.');
      return;
    }

    showStatusReady(data);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
