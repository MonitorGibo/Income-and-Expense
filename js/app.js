function getLocalDateString() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().split('T')[0];
}

document.addEventListener('DOMContentLoaded', () => {
  const dateInput = document.getElementById('tx-date');
  dateInput.value = getLocalDateString();

  UIModule.updateStatus();
  UIModule.render(StorageModule.getAll());

  // Initial sync & pull on startup if online
  if (navigator.onLine) {
    SyncModule.syncPending().then(() => SyncModule.pullRemote());
  }

  // Tab navigation
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn, .tab-content').forEach(el => el.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
      ChartModule.resizeCharts();
    });
  });

  // Income / Expense Mode Toggle
  const btnInc = document.getElementById('btn-mode-income');
  const btnExp = document.getElementById('btn-mode-expense');
  const typeInput = document.getElementById('tx-type');
  const lblWallet = document.getElementById('lbl-wallet');
  const lblCat = document.getElementById('lbl-category');
  const catInput = document.getElementById('tx-category');
  const btnSave = document.getElementById('btn-save');

  function setMode(mode) {
    typeInput.value = mode;
    if (mode === 'income') {
      btnInc.classList.add('active');
      btnExp.classList.remove('active');
      lblWallet.textContent = 'Saan Pumasok (Wallet / Bank)';
      lblCat.textContent = 'Category (Pinagmulan ng Kita)';
      catInput.placeholder = 'hal. Sahod, Benta, Side Hustle';
      btnSave.textContent = 'I-save ang Income';
    } else {
      btnExp.classList.add('active');
      btnInc.classList.remove('active');
      lblWallet.textContent = 'Saan Kinuha (Wallet / Bank)';
      lblCat.textContent = 'Category (Saan Ginastos)';
      catInput.placeholder = 'hal. Pagkain, Pamasahe, Bills';
      btnSave.textContent = 'I-save ang Expense';
    }
  }
  btnInc.addEventListener('click', () => setMode('income'));
  btnExp.addEventListener('click', () => setMode('expense'));

  // Save transaction with double-submit guard
  let isSubmitting = false;
  document.getElementById('tx-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (isSubmitting) return;
    isSubmitting = true;

    try {
      const tx = {
        id: Date.now().toString(),
        type: typeInput.value,
        wallet: document.getElementById('tx-wallet').value,
        amount: parseFloat(document.getElementById('tx-amount').value),
        category: catInput.value.trim(),
        description: document.getElementById('tx-desc').value.trim(),
        date: dateInput.value || getLocalDateString()
      };
      StorageModule.add(tx);
      e.target.reset();
      typeInput.value = tx.type;
      dateInput.value = getLocalDateString();
      UIModule.render(StorageModule.getAll());
      await SyncModule.syncPending();
    } finally {
      isSubmitting = false;
    }
  });

  // Search & Filter History
  document.getElementById('search-input').addEventListener('input', e => {
    UIModule.searchQuery = e.target.value;
    UIModule.renderHistory(StorageModule.getAll());
  });

  document.querySelectorAll('.pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      UIModule.filterType = pill.dataset.filter;
      UIModule.renderHistory(StorageModule.getAll());
    });
  });

  document.getElementById('toggle-history-btn').addEventListener('click', () => {
    UIModule.showAllHistory = !UIModule.showAllHistory;
    UIModule.renderHistory(StorageModule.getAll());
  });

  // Auto-sync when online
  window.addEventListener('online', () => {
    UIModule.updateStatus();
    SyncModule.syncPending().then(() => SyncModule.pullRemote());
  });
  window.addEventListener('offline', () => UIModule.updateStatus());
  document.getElementById('sync-now-btn').addEventListener('click', () => {
    SyncModule.syncPending().then(() => SyncModule.pullRemote());
  });

  // PWA Install button
  let deferredPrompt;
  const installBtn = document.getElementById('install-btn');
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt = null;
    installBtn.hidden = true;
  });

  // Service Worker
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
});
