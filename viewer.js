(function () {
  'use strict';

  let scanData = null;
  let viewMode = 'full';
  let searchQuery = '';

  const els = {
    toolbarTitle: document.getElementById('toolbarTitle'),
    toolbarMeta: document.getElementById('toolbarMeta'),
    btnPrintPdf: document.getElementById('btnPrintPdf'),
    btnExportMenu: document.getElementById('btnExportMenu'),
    exportMenu: document.getElementById('exportMenu'),
    searchInput: document.getElementById('searchInput'),
    modeFullBtn: document.getElementById('modeFullBtn'),
    modeListBtn: document.getElementById('modeListBtn'),
    chkPageDividers: document.getElementById('chkPageDividers'),
    chkFeedback: document.getElementById('chkFeedback'),
    chkCompact: document.getElementById('chkCompact'),
    toast: document.getElementById('toast'),
    loadingState: document.getElementById('loadingState'),
    emptyState: document.getElementById('emptyState'),
    errorState: document.getElementById('errorState'),
    errorStateMessage: document.getElementById('errorStateMessage'),
    btnReloadViewer: document.getElementById('btnReloadViewer'),
    quizSheet: document.getElementById('quizSheet'),
    docHeader: document.getElementById('docHeader'),
    docCourseName: document.getElementById('docCourseName'),
    docTitle: document.getElementById('docTitle'),
    docSummary: document.getElementById('docSummary'),
    questionsContainer: document.getElementById('questionsContainer'),
    docFooter: document.getElementById('docFooter'),
    footerTimestamp: document.getElementById('footerTimestamp'),
    footerSourceLink: document.getElementById('footerSourceLink')
  };

  let toastTimer = null;
  function showToast(msg, durationMs = 3200) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    if (durationMs > 0) {
      toastTimer = setTimeout(() => {
        els.toast.classList.add('hidden');
      }, durationMs);
    }
  }

  function setToolbarActionsEnabled(enabled) {
    els.btnPrintPdf.disabled = !enabled;
    els.btnExportMenu.disabled = !enabled;
  }

  function showViewState(stateName, errorMsg = '') {
    els.loadingState.classList.toggle('hidden', stateName !== 'loading');
    els.emptyState.classList.toggle('hidden', stateName !== 'empty');
    els.errorState.classList.toggle('hidden', stateName !== 'error');
    els.quizSheet.classList.toggle('hidden', stateName !== 'ready');

    if (stateName === 'error' && errorMsg) {
      els.errorStateMessage.textContent = errorMsg;
    }
    setToolbarActionsEnabled(stateName === 'ready');
  }

  function getFilteredQuestions() {
    const questions = Array.isArray(scanData?.questions) ? scanData.questions : [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return questions;
    return questions.filter((item) => {
      const hay = [
        item.qno,
        item.qtypeLabel,
        item.questionTextPlain,
        item.rightAnswerPlain,
        item.feedbackPlain,
        ...(item.options || []).map((o) => `${o.label} ${o.text}`)
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function createQuestionCard(q, index) {
    const card = document.createElement('article');
    card.className = 'question-card';
    card.dataset.pageIndex = String(q.pageIndex ?? 0);
    card.dataset.questionId = q.id || String(index);

    const header = document.createElement('header');
    header.className = 'q-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'q-title-wrap';

    const titleEl = document.createElement('h2');
    titleEl.className = 'q-title';
    titleEl.textContent = `Soal ${q.qno || index + 1}`;
    titleWrap.appendChild(titleEl);

    const pageChip = document.createElement('span');
    pageChip.className = 'q-page-chip';
    pageChip.textContent = `Hal. ${Number(q.pageIndex || 0) + 1}`;
    titleWrap.appendChild(pageChip);

    const headerRight = document.createElement('div');
    headerRight.className = 'q-header-right';

    [q.qtypeLabel, q.state, q.grade].filter(Boolean).forEach((badgeText) => {
      const badge = document.createElement('span');
      badge.className = 'q-badge';
      badge.textContent = badgeText;
      headerRight.appendChild(badge);
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn-copy-q';
    copyBtn.textContent = 'Salin';
    copyBtn.setAttribute('aria-label', `Salin Soal ${q.qno || index + 1}`);
    copyBtn.addEventListener('click', async () => {
      const singleText = globalThis.EldiruUtils.formatAsPlainText(
        { meta: { quizTitle: `Soal ${q.qno || index + 1}` }, questions: [q] },
        { includePageMarkers: false, includeFeedback: els.chkFeedback.checked }
      );
      await navigator.clipboard.writeText(singleText);
      showToast(`Soal ${q.qno || index + 1} disalin ke clipboard.`);
    });
    headerRight.appendChild(copyBtn);

    header.appendChild(titleWrap);
    header.appendChild(headerRight);
    card.appendChild(header);

    const body = document.createElement('div');
    body.className = 'q-body';

    if (viewMode === 'full') {
      const qtextDiv = document.createElement('div');
      qtextDiv.className = 'qtext';
      qtextDiv.innerHTML = q.questionTextHtml || '<p><em>(Tidak ada teks soal)</em></p>';
      body.appendChild(qtextDiv);

      if (q.answerBlockHtml) {
        const ablockDiv = document.createElement('div');
        ablockDiv.className = 'ablock';
        ablockDiv.innerHTML = q.answerBlockHtml;
        body.appendChild(ablockDiv);
      }

      if (els.chkFeedback.checked) {
        if (q.feedbackHtml) {
          const fbDiv = document.createElement('div');
          fbDiv.className = 'feedback-box';
          fbDiv.innerHTML = q.feedbackHtml;
          body.appendChild(fbDiv);
        } else if (q.rightAnswerPlain) {
          const fbDiv = document.createElement('div');
          fbDiv.className = 'feedback-box';
          fbDiv.textContent = q.rightAnswerPlain;
          body.appendChild(fbDiv);
        }
      }
    } else {
      const textDiv = document.createElement('div');
      textDiv.className = 'list-question-text';
      textDiv.textContent = q.questionTextPlain || '(Teks soal kosong atau berupa gambar)';
      body.appendChild(textDiv);

      if (Array.isArray(q.options) && q.options.length > 0) {
        const ul = document.createElement('ul');
        ul.className = 'list-options';
        for (const opt of q.options) {
          const li = document.createElement('li');
          li.className = 'list-option';
          if (opt.checked) li.classList.add('is-checked');
          if (opt.correctness === 'correct') li.classList.add('is-correct');
          if (opt.correctness === 'incorrect') li.classList.add('is-incorrect');

          const marker = document.createElement('span');
          marker.className = 'list-opt-marker';
          marker.textContent = opt.label ? `${opt.label}.` : (opt.checked ? '[*]' : '-');

          const optText = document.createElement('span');
          optText.textContent = opt.text;

          li.appendChild(marker);
          li.appendChild(optText);
          ul.appendChild(li);
        }
        body.appendChild(ul);
      }

      if (
        (Array.isArray(q.availableChoices) && q.availableChoices.length > 0) ||
        (Array.isArray(q.unitChoices) && q.unitChoices.length > 0) ||
        q.answerHint
      ) {
        const metaNote = document.createElement('div');
        metaNote.className = 'list-meta-note';
        const parts = [];
        if (q.availableChoices?.length > 0) {
          parts.push(`Pilihan tersedia: ${q.availableChoices.join(' | ')}`);
        }
        if (q.unitChoices?.length > 0) {
          parts.push(`Pilihan satuan: ${q.unitChoices.join(' | ')}`);
        }
        if (q.answerHint) {
          parts.push(q.answerHint);
        }
        metaNote.textContent = parts.join(' | ');
        body.appendChild(metaNote);
      }

      if (els.chkFeedback.checked && (q.rightAnswerPlain || q.feedbackPlain)) {
        const fbDiv = document.createElement('div');
        fbDiv.className = 'feedback-box';
        fbDiv.textContent = q.rightAnswerPlain || q.feedbackPlain;
        body.appendChild(fbDiv);
      }
    }

    card.appendChild(body);
    return card;
  }

  function renderFooter(meta) {
    const parts = [];
    if (scanData?.scannedAt) parts.push(`Waktu pindai: ${scanData.scannedAt}`);
    if (meta?.mode) parts.push(`Mode: ${meta.mode}`);

    els.footerTimestamp.textContent = parts.join(' | ');

    if (meta?.sourceUrl && /^https?:\/\//i.test(meta.sourceUrl)) {
      els.footerSourceLink.href = meta.sourceUrl;
      els.footerSourceLink.classList.remove('hidden');
    } else {
      els.footerSourceLink.classList.add('hidden');
    }

    els.docFooter.classList.toggle('hidden', parts.length === 0 && !meta?.sourceUrl);
  }

  function renderQuestions() {
    if (!scanData || !Array.isArray(scanData.questions) || scanData.questions.length === 0) {
      els.toolbarMeta.textContent = 'Belum ada data soal';
      els.docFooter.classList.add('hidden');
      showViewState('empty');
      return;
    }

    showViewState('ready');

    const meta = scanData.meta || {};
    const filtered = getFilteredQuestions();
    const uniquePages = new Set(scanData.questions.map((q) => q.pageIndex)).size;

    els.toolbarTitle.textContent = meta.quizTitle || 'Eldiru Quiz';
    els.toolbarMeta.textContent = `${scanData.questions.length} soal, ${uniquePages} halaman`;
    els.docCourseName.textContent = meta.courseName || 'ELDIRU QUIZ';
    els.docTitle.textContent = meta.quizTitle || 'Daftar Soal Quiz';
    els.docSummary.textContent = `${filtered.length} dari ${scanData.questions.length} soal ditampilkan (${uniquePages} halaman)`;
    document.title = `${meta.quizTitle || 'Eldiru Quiz'} | Eldiru Quiz Viewer`;

    renderFooter(meta);
    els.questionsContainer.innerHTML = '';

    if (filtered.length === 0) {
      const noMatch = document.createElement('div');
      noMatch.className = 'state-card';

      const heading = document.createElement('h2');
      heading.textContent = 'Tidak Ada Soal yang Cocok';
      const desc = document.createElement('p');
      desc.textContent = `Kata kunci "${searchQuery}" tidak ditemukan pada soal atau pilihan jawaban.`;
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn btn-outline btn-sm';
      resetBtn.textContent = 'Hapus Pencarian';
      resetBtn.addEventListener('click', () => {
        searchQuery = '';
        els.searchInput.value = '';
        renderQuestions();
        els.searchInput.focus();
      });

      noMatch.appendChild(heading);
      noMatch.appendChild(desc);
      noMatch.appendChild(resetBtn);
      els.questionsContainer.appendChild(noMatch);
      return;
    }

    let lastPage = null;
    for (let i = 0; i < filtered.length; i += 1) {
      const q = filtered[i];
      if (els.chkPageDividers.checked && q.pageIndex !== lastPage) {
        lastPage = q.pageIndex;
        const divider = document.createElement('div');
        divider.className = 'page-divider';
        divider.dataset.pageIndex = String(q.pageIndex ?? 0);
        divider.textContent = `Halaman ${Number(q.pageIndex || 0) + 1}`;
        els.questionsContainer.appendChild(divider);
      }
      els.questionsContainer.appendChild(createQuestionCard(q, i));
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    return chrome.downloads
      .download({
        url,
        filename,
        saveAs: false
      })
      .finally(() => {
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      });
  }

  async function handleExport(action) {
    if (!scanData) return;
    const opts = {
      includeFeedback: els.chkFeedback.checked,
      includePageMarkers: els.chkPageDividers.checked
    };
    const filteredData = {
      ...scanData,
      questions: getFilteredQuestions()
    };
    const baseName = globalThis.EldiruUtils.slugifyFilename(scanData.meta?.quizTitle || 'eldiru-quiz');

    if (action === 'copy-md') {
      const md = globalThis.EldiruUtils.formatAsMarkdown(filteredData, { ...opts, includeInputPrompt: true });
      await navigator.clipboard.writeText(md);
      showToast('Markdown (+ Prompt AI) disalin ke clipboard.');
    } else if (action === 'copy-txt') {
      const txt = globalThis.EldiruUtils.formatAsPlainText(filteredData, opts);
      await navigator.clipboard.writeText(txt);
      showToast('Daftar soal (Teks) disalin ke clipboard.');
    } else if (action === 'dl-md') {
      const md = globalThis.EldiruUtils.formatAsMarkdown(filteredData, { ...opts, includeInputPrompt: true });
      await downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${baseName}.md`);
      showToast(`File ${baseName}.md (+ Prompt AI) berhasil diunduh.`);
    } else if (action === 'dl-txt') {
      const txt = globalThis.EldiruUtils.formatAsPlainText(filteredData, opts);
      await downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${baseName}.txt`);
      showToast(`File ${baseName}.txt berhasil diunduh.`);
    }
  }

  function expandTextareasForPrint() {
    const areas = els.questionsContainer.querySelectorAll('textarea');
    for (const ta of areas) {
      if (ta.dataset.origHeight === undefined) {
        ta.dataset.origHeight = ta.style.height || '';
      }
      ta.style.height = 'auto';
      ta.style.height = `${Math.max(ta.scrollHeight + 6, 48)}px`;
    }
  }

  function restoreTextareasAfterPrint() {
    const areas = els.questionsContainer.querySelectorAll('textarea');
    for (const ta of areas) {
      if (ta.dataset.origHeight !== undefined) {
        ta.style.height = ta.dataset.origHeight;
        delete ta.dataset.origHeight;
      }
    }
  }

  function triggerPrintPdf() {
    expandTextareasForPrint();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
      });
    });
  }

  function setExportMenuOpen(open, returnFocus = false) {
    els.exportMenu.classList.toggle('hidden', !open);
    els.btnExportMenu.setAttribute('aria-expanded', String(open));
    if (open) {
      const firstItem = els.exportMenu.querySelector('[role="menuitem"]');
      firstItem?.focus();
    } else if (returnFocus) {
      els.btnExportMenu.focus();
    }
  }

  function bindEvents() {
    els.searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value || '';
      renderQuestions();
    });

    els.modeFullBtn.addEventListener('click', () => {
      viewMode = 'full';
      els.modeFullBtn.classList.add('active');
      els.modeFullBtn.setAttribute('aria-pressed', 'true');
      els.modeListBtn.classList.remove('active');
      els.modeListBtn.setAttribute('aria-pressed', 'false');
      renderQuestions();
    });

    els.modeListBtn.addEventListener('click', () => {
      viewMode = 'list';
      els.modeListBtn.classList.add('active');
      els.modeListBtn.setAttribute('aria-pressed', 'true');
      els.modeFullBtn.classList.remove('active');
      els.modeFullBtn.setAttribute('aria-pressed', 'false');
      renderQuestions();
    });

    els.chkPageDividers.addEventListener('change', renderQuestions);
    els.chkFeedback.addEventListener('change', renderQuestions);
    els.chkCompact.addEventListener('change', () => {
      document.body.classList.toggle('compact-mode', els.chkCompact.checked);
    });

    els.btnPrintPdf.addEventListener('click', triggerPrintPdf);
    els.btnReloadViewer.addEventListener('click', () => loadStoredScan());
    window.addEventListener('beforeprint', expandTextareasForPrint);
    window.addEventListener('afterprint', restoreTextareasAfterPrint);

    els.btnExportMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = !els.exportMenu.classList.contains('hidden');
      setExportMenuOpen(!isOpen, false);
    });

    els.exportMenu.addEventListener('keydown', (e) => {
      const items = Array.from(els.exportMenu.querySelectorAll('[role="menuitem"]'));
      const currentIdx = items.indexOf(document.activeElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        setExportMenuOpen(false, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = items[(currentIdx + 1) % items.length];
        next?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = items[(currentIdx - 1 + items.length) % items.length];
        prev?.focus();
      }
    });

    document.addEventListener('click', () => {
      if (!els.exportMenu.classList.contains('hidden')) {
        setExportMenuOpen(false, false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !els.exportMenu.classList.contains('hidden')) {
        setExportMenuOpen(false, true);
      }
    });

    els.exportMenu.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-export]');
      if (!btn) return;
      setExportMenuOpen(false, false);
      if (btn.dataset.export === 'print-pdf') {
        triggerPrintPdf();
        return;
      }
      handleExport(btn.dataset.export).catch((err) => {
        showToast(`Ekspor gagal: ${err?.message || 'Error'}`, 4000);
      });
    });
  }

  async function loadStoredScan() {
    showViewState('loading');
    try {
      const stored = await chrome.storage.local.get(['eldiruLatestScan']);
      scanData = stored?.eldiruLatestScan || null;
      renderQuestions();
    } catch (err) {
      showViewState('error', err?.message || 'Gagal membaca data tersimpan dari browser.');
    }
  }

  function init() {
    bindEvents();
    loadStoredScan();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
