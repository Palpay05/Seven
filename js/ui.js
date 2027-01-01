/* SEVEN - Small DOM/HTML helpers */
(function (root) {
  'use strict';

  function esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.add('hidden');
    }, 2600);
  }

  function openModal(html, onBind) {
    const rootEl = document.getElementById('modalRoot');
    const sheet = document.getElementById('modalSheet');
    if (!rootEl || !sheet) return;
    sheet.innerHTML = html;
    rootEl.classList.remove('hidden');
    rootEl.onclick = function (e) {
      if (e.target === rootEl) closeModal();
    };
    if (typeof onBind === 'function') {
      onBind(sheet);
    }
  }

  function closeModal() {
    const rootEl = document.getElementById('modalRoot');
    if (rootEl) rootEl.classList.add('hidden');
  }

  function statusChipHtml(status) {
    if (status === 'full') return '<span class="chip chip-full">Full</span>';
    if (status === 'minimum') return '<span class="chip chip-minimum">Minimum</span>';
    if (status === 'shield') return '<span class="chip chip-shield">Shield</span>';
    if (status === 'recovery') return '<span class="chip chip-recovery">Recovery</span>';
    if (status === 'missed') return '<span class="chip chip-missed">× Missed</span>';
    return '<span class="chip chip-unmarked">Not marked</span>';
  }

  root.SevenUI = {
    esc: esc,
    showToast: showToast,
    openModal: openModal,
    closeModal: closeModal,
    statusChipHtml: statusChipHtml
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
