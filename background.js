/**
 * Background Service Worker (MV3) for Eldiru Quiz Capture & List.
 * Coordinates script injection, scan state/buffering, storage persistence, and rate-limited tab screenshots.
 */

const MIN_CAPTURE_INTERVAL_MS = 580;

let activeScan = {
  scanId: null,
  tabId: null,
  status: 'idle', // idle | running | done | error | aborted
  current: 0,
  total: 0,
  collectedCount: 0,
  statusText: '',
  autoAction: 'view',
  error: ''
};

const scanBuffers = new Map();
let lastCaptureAt = 0;
let captureQueue = Promise.resolve();

let activeFill = {
  fillId: null,
  tabId: null,
  status: 'idle', // idle | running | done | error | aborted
  answers: {},
  totalAnswers: 0,
  filledQnos: [],
  failedItems: [],
  pagesProcessed: 0,
  visitedPages: [],
  autoAdvance: true,
  delayMs: 500,
  waitingForLoad: false,
  statusText: '',
  error: ''
};
let fillLoadTimer = null;

function clearFillLoadTimer() {
  if (fillLoadTimer) {
    clearTimeout(fillLoadTimer);
    fillLoadTimer = null;
  }
}

function publicFillState() {
  return {
    fillId: activeFill.fillId,
    tabId: activeFill.tabId,
    status: activeFill.status,
    totalAnswers: activeFill.totalAnswers,
    filledQnos: [...activeFill.filledQnos],
    failedItems: [...activeFill.failedItems],
    pagesProcessed: activeFill.pagesProcessed,
    visitedPages: [...activeFill.visitedPages],
    autoAdvance: activeFill.autoAdvance,
    waitingForLoad: activeFill.waitingForLoad,
    statusText: activeFill.statusText,
    error: activeFill.error
  };
}

function broadcastFillUpdate() {
  chrome.runtime.sendMessage({
    type: 'POPUP_FILL_UPDATE',
    fill: publicFillState()
  }).catch(() => {});
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function broadcastScanUpdate() {
  chrome.runtime.sendMessage({
    type: 'POPUP_SCAN_UPDATE',
    scan: { ...activeScan }
  }).catch(() => {});
}

async function ensureInjected(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['lib/parser-utils.js', 'content.js']
  });
}

async function handleDetectTab(tabId) {
  await ensureInjected(tabId);
  const response = await chrome.tabs.sendMessage(tabId, { type: 'ELDIRU_DETECT' });
  return response;
}

async function handleStartScan(payload) {
  const { tabId, options = {}, autoAction = 'view' } = payload;
  const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  activeScan = {
    scanId,
    tabId,
    status: 'running',
    current: 0,
    total: 0,
    collectedCount: 0,
    statusText: 'Menyiapkan pemindaian halaman...',
    autoAction,
    error: ''
  };

  scanBuffers.set(scanId, new Map());
  broadcastScanUpdate();

  await ensureInjected(tabId);
  const response = await chrome.tabs.sendMessage(tabId, {
    type: 'ELDIRU_START_SCAN',
    options: {
      ...options,
      scanId
    }
  });

  if (!response?.ok) {
    activeScan.status = 'error';
    activeScan.error = response?.error || 'Gagal memulai pemindaian.';
    broadcastScanUpdate();
  }

  return { ok: true, scanId };
}

function mergePageQuestions(scanId, questions) {
  let buffer = scanBuffers.get(scanId);
  if (!buffer) {
    buffer = new Map();
    scanBuffers.set(scanId, buffer);
  }
  for (const q of questions || []) {
    if (!q || !q.id) continue;
    if (!buffer.has(q.id)) {
      buffer.set(q.id, { ...q, _order: buffer.size });
    }
  }
  if (activeScan.scanId === scanId) {
    activeScan.collectedCount = buffer.size;
  }
}

async function finalizeScan(scanId, meta) {
  const buffer = scanBuffers.get(scanId) || new Map();
  const sortedQuestions = Array.from(buffer.values())
    .sort((a, b) => {
      const pageDiff = (Number(a.pageIndex) || 0) - (Number(b.pageIndex) || 0);
      if (pageDiff !== 0) return pageDiff;
      return (a._order || 0) - (b._order || 0);
    })
    .map(({ _order, ...rest }) => rest);

  const autoAction = activeScan.scanId === scanId ? activeScan.autoAction : 'view';
  const ssEnabled = autoAction === 'ss';

  const scanData = {
    meta: {
      ...(meta || {}),
      totalQuestions: sortedQuestions.length,
      ssEnabled
    },
    questions: sortedQuestions,
    scannedAt: new Date().toLocaleString('id-ID')
  };

  await chrome.storage.local.set({ eldiruLatestScan: scanData });
  scanBuffers.delete(scanId);

  if (activeScan.scanId === scanId) {
    activeScan.status = 'done';
    activeScan.collectedCount = sortedQuestions.length;
    activeScan.statusText = ssEnabled
      ? 'Selesai. Membuka halaman untuk mengunduh screenshot...'
      : `Selesai! ${sortedQuestions.length} soal siap dibuka.`;
    broadcastScanUpdate();
  }

  if (ssEnabled) {
    const viewerUrl = chrome.runtime.getURL('viewer.html?autoss=1');
    await chrome.tabs.create({ url: viewerUrl });
  }
}

function captureVisibleTabRateLimited(windowId) {
  const task = captureQueue.then(async () => {
    const now = Date.now();
    const waitMs = Math.max(0, MIN_CAPTURE_INTERVAL_MS - (now - lastCaptureAt));
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    try {
      lastCaptureAt = Date.now();
      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
      return { ok: true, dataUrl };
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (msg.toLowerCase().includes('quota') || msg.includes('MAX_CAPTURE_VISIBLE_TAB')) {
        await sleep(750);
        lastCaptureAt = Date.now();
        const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
        return { ok: true, dataUrl };
      }
      throw err;
    }
  });

  captureQueue = task.catch(() => {});
  return task;
}

async function processCurrentFillPage(fillId) {
  if (activeFill.fillId !== fillId || activeFill.status !== 'running') {
    return;
  }

  try {
    await ensureInjected(activeFill.tabId);
    const res = await chrome.tabs.sendMessage(activeFill.tabId, {
      type: 'ELDIRU_FILL_CURRENT_PAGE',
      answers: activeFill.answers
    });

    if (activeFill.fillId !== fillId || activeFill.status !== 'running') {
      return;
    }

    if (!res?.ok) {
      throw new Error(res?.error || 'Gagal mengisi soal di halaman aktif.');
    }

    const filledSet = new Set(activeFill.filledQnos);
    for (const qno of res.filled || []) {
      filledSet.add(String(qno));
    }
    activeFill.filledQnos = Array.from(filledSet);

    for (const f of res.failed || []) {
      if (!activeFill.failedItems.some((item) => item.qno === f.qno)) {
        activeFill.failedItems.push(f);
      }
    }

    activeFill.pagesProcessed += 1;
    if (Number.isInteger(res.currentPageIndex) && !activeFill.visitedPages.includes(res.currentPageIndex)) {
      activeFill.visitedPages.push(res.currentPageIndex);
    }

    const remainingKeys = Object.keys(activeFill.answers).filter((k) => !filledSet.has(k));
    const shouldAdvance =
      activeFill.autoAdvance &&
      remainingKeys.length > 0 &&
      res.canAdvance &&
      !res.isLastPage &&
      res.nextPageIndex !== null &&
      !activeFill.visitedPages.includes(res.nextPageIndex);

    if (shouldAdvance) {
      activeFill.statusText = `Halaman ${res.currentPageIndex + 1} diisi (${activeFill.filledQnos.length}/${activeFill.totalAnswers}). Pindah ke halaman ${res.nextPageIndex + 1}...`;
      activeFill.waitingForLoad = true;
      broadcastFillUpdate();

      await sleep(activeFill.delayMs);
      if (activeFill.fillId !== fillId || activeFill.status !== 'running') {
        return;
      }

      clearFillLoadTimer();
      fillLoadTimer = setTimeout(() => {
        if (activeFill.fillId === fillId && activeFill.status === 'running' && activeFill.waitingForLoad) {
          activeFill.status = 'error';
          activeFill.waitingForLoad = false;
          activeFill.error = 'Batas waktu tunggu muat halaman berikutnya terlewati (20 detik).';
          activeFill.statusText = activeFill.error;
          broadcastFillUpdate();
        }
      }, 20000);

      const clickRes = await chrome.tabs.sendMessage(activeFill.tabId, {
        type: 'ELDIRU_CLICK_NEXT_PAGE'
      });

      if (!clickRes?.ok) {
        clearFillLoadTimer();
        activeFill.waitingForLoad = false;
        activeFill.status = 'done';
        activeFill.statusText = `Selesai! ${activeFill.filledQnos.length} dari ${activeFill.totalAnswers} jawaban diisi di ${activeFill.pagesProcessed} halaman. Periksa kembali sebelum Finish attempt.`;
        broadcastFillUpdate();
      }
      return;
    }

    clearFillLoadTimer();
    activeFill.waitingForLoad = false;
    activeFill.status = 'done';
    activeFill.statusText = `Selesai! ${activeFill.filledQnos.length} dari ${activeFill.totalAnswers} jawaban berhasil diisi di ${activeFill.pagesProcessed} halaman. Periksa kembali sebelum Finish attempt.`;
    broadcastFillUpdate();
  } catch (err) {
    clearFillLoadTimer();
    activeFill.waitingForLoad = false;
    activeFill.status = 'error';
    activeFill.error = err?.message || 'Terjadi kesalahan saat mengisi jawaban.';
    activeFill.statusText = activeFill.error;
    broadcastFillUpdate();
  }
}

async function handleStartFill(payload) {
  const { tabId, answers = {}, autoAdvance = true, delayMs = 500 } = payload;
  clearFillLoadTimer();

  const keys = Object.keys(answers);
  if (keys.length === 0) {
    throw new Error('Tidak ada jawaban untuk diisi.');
  }

  const fillId = `fill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  activeFill = {
    fillId,
    tabId,
    status: 'running',
    answers,
    totalAnswers: keys.length,
    filledQnos: [],
    failedItems: [],
    pagesProcessed: 0,
    visitedPages: [],
    autoAdvance: Boolean(autoAdvance),
    delayMs: Number.isFinite(Number(delayMs)) ? Math.max(150, Number(delayMs)) : 500,
    waitingForLoad: false,
    statusText: 'Mengisi jawaban pada halaman aktif...',
    error: ''
  };
  broadcastFillUpdate();

  processCurrentFillPage(fillId);
  return { ok: true, fillId };
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (
    activeFill.status !== 'running' ||
    !activeFill.waitingForLoad ||
    tabId !== activeFill.tabId ||
    changeInfo.status !== 'complete'
  ) {
    return;
  }

  clearFillLoadTimer();
  activeFill.waitingForLoad = false;

  const currentUrl = String(tab?.url || '').toLowerCase();
  if (currentUrl.includes('/login/index.php')) {
    activeFill.status = 'error';
    activeFill.error = 'Sesi Eldiru habis dan diarahkan ke login.';
    activeFill.statusText = activeFill.error;
    broadcastFillUpdate();
    return;
  }

  if (currentUrl.includes('/mod/quiz/summary.php') || currentUrl.includes('/mod/quiz/review.php')) {
    activeFill.status = 'done';
    activeFill.statusText = `Selesai! ${activeFill.filledQnos.length} dari ${activeFill.totalAnswers} jawaban berhasil diisi di ${activeFill.pagesProcessed} halaman. Halaman ringkasan tercapai.`;
    broadcastFillUpdate();
    return;
  }

  const currentFillId = activeFill.fillId;
  sleep(350).then(() => {
    processCurrentFillPage(currentFillId);
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === 'BG_DETECT_TAB') {
    handleDetectTab(message.tabId)
      .then((res) => sendResponse(res))
      .catch((err) => {
        sendResponse({
          ok: false,
          error: err?.message || 'Tidak dapat mengakses tab ini (halaman browser sistem tidak didukung).'
        });
      });
    return true;
  }

  if (message.type === 'BG_GET_SCAN_STATE') {
    chrome.storage.local.get(['eldiruLatestScan'])
      .then((stored) => {
        const latest = stored?.eldiruLatestScan;
        sendResponse({
          ok: true,
          scan: { ...activeScan },
          hasLatestScan: Boolean(latest && Array.isArray(latest.questions) && latest.questions.length > 0),
          latestSummary: latest
            ? {
                quizTitle: latest.meta?.quizTitle || 'Quiz Eldiru',
                totalQuestions: latest.questions?.length || 0,
                scannedAt: latest.scannedAt || ''
              }
            : null
        });
      })
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Gagal membaca status.' }));
    return true;
  }

  if (message.type === 'BG_START_SCAN') {
    handleStartScan(message)
      .then((res) => sendResponse(res))
      .catch((err) => {
        activeScan.status = 'error';
        activeScan.error = err?.message || 'Gagal memulai scan.';
        broadcastScanUpdate();
        sendResponse({ ok: false, error: activeScan.error });
      });
    return true;
  }

  if (message.type === 'BG_ABORT_SCAN') {
    if (activeScan.tabId && activeScan.status === 'running') {
      chrome.tabs.sendMessage(activeScan.tabId, { type: 'ELDIRU_ABORT_SCAN' }).catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'BG_OPEN_VIEWER') {
    const viewerUrl = chrome.runtime.getURL(message.autoSs ? 'viewer.html?autoss=1' : 'viewer.html');
    chrome.tabs.create({ url: viewerUrl })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err?.message }));
    return true;
  }

  if (message.type === 'BG_CAPTURE_VISIBLE_TAB') {
    Promise.resolve(sender?.tab?.windowId)
      .then(async (winId) => {
        if (winId !== undefined) return winId;
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        return tabs[0]?.windowId;
      })
      .then((windowId) => {
        if (windowId === undefined) {
          throw new Error('Window tab tidak ditemukan.');
        }
        return captureVisibleTabRateLimited(windowId);
      })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Gagal mengambil tangkapan layar.' }));
    return true;
  }

  if (message.type === 'ELDIRU_SCAN_PROGRESS') {
    if (activeScan.scanId === message.scanId) {
      activeScan.status = 'running';
      activeScan.current = message.current || 0;
      activeScan.total = message.total || 0;
      activeScan.statusText = message.statusText || '';
      broadcastScanUpdate();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'ELDIRU_SCAN_PAGE_RESULT') {
    mergePageQuestions(message.scanId, message.questions);
    broadcastScanUpdate();
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'ELDIRU_SCAN_DONE') {
    finalizeScan(message.scanId, message.meta)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => {
        if (activeScan.scanId === message.scanId) {
          activeScan.status = 'error';
          activeScan.error = err?.message || 'Gagal menyimpan hasil scan.';
          broadcastScanUpdate();
        }
        sendResponse({ ok: false, error: err?.message });
      });
    return true;
  }

  if (message.type === 'ELDIRU_SCAN_ERROR') {
    scanBuffers.delete(message.scanId);
    if (activeScan.scanId === message.scanId) {
      activeScan.status = 'error';
      activeScan.error = message.error || 'Pemindaian gagal.';
      activeScan.statusText = activeScan.error;
      broadcastScanUpdate();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'ELDIRU_SCAN_ABORTED') {
    scanBuffers.delete(message.scanId);
    if (activeScan.scanId === message.scanId) {
      activeScan.status = 'aborted';
      activeScan.statusText = 'Pemindaian dibatalkan oleh pengguna.';
      broadcastScanUpdate();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'BG_GET_FILL_STATE') {
    sendResponse({ ok: true, fill: publicFillState() });
    return false;
  }

  if (message.type === 'BG_START_FILL') {
    handleStartFill(message)
      .then((res) => sendResponse(res))
      .catch((err) => {
        clearFillLoadTimer();
        activeFill.status = 'error';
        activeFill.waitingForLoad = false;
        activeFill.error = err?.message || 'Gagal memulai pengisian jawaban.';
        activeFill.statusText = activeFill.error;
        broadcastFillUpdate();
        sendResponse({ ok: false, error: activeFill.error });
      });
    return true;
  }

  if (message.type === 'BG_ABORT_FILL') {
    clearFillLoadTimer();
    if (activeFill.status === 'running') {
      activeFill.status = 'aborted';
      activeFill.waitingForLoad = false;
      activeFill.statusText = `Pengisian dihentikan (${activeFill.filledQnos.length}/${activeFill.totalAnswers} terisi).`;
      broadcastFillUpdate();
    }
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
