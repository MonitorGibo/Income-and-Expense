document.addEventListener('DOMContentLoaded', () => {
  const today = UIModule.getLocalDateString();
  const dateInput = document.getElementById('tx-date');
  const monthPicker = document.getElementById('money-month-picker');

  dateInput.value = today;
  monthPicker.value = today.slice(0, 7);
  UIModule.selectedMonth = monthPicker.value;

  UIModule.updateStatus();
  UIModule.render(StorageModule.getAll());

  // Initialize Menu, Loans, Farm, Budget, and Overall Summary modules
  MenuModule.init();
  LoansModule.init();
  FarmModule.init();
  if (typeof BudgetModule !== 'undefined') BudgetModule.init();
  OverviewModule.init();

  // Non-blocking background sync after instant first paint
  if (navigator.onLine) {
    setTimeout(() => {
      SyncModule.syncPending().then(() => SyncModule.pullRemote());
    }, 150);
  }

  // Period segmented control (Day | Month | Year / All)
  document.querySelectorAll('#money-period-tabs .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#money-period-tabs .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      UIModule.periodMode = btn.dataset.period;
      monthPicker.hidden = UIModule.periodMode !== 'month';
      UIModule.render(StorageModule.getAll());
    });
  });

  monthPicker.addEventListener('change', e => {
    UIModule.selectedMonth = e.target.value;
    UIModule.render(StorageModule.getAll());
    if (typeof BudgetModule !== 'undefined') BudgetModule.render();
  });

  // Money Tracker bottom navigation
  document.querySelectorAll('[data-nav="money"] [data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-nav="money"] .nav-btn').forEach(el => el.classList.remove('active'));
      document.querySelectorAll('#app-money .tab-content').forEach(el => el.classList.remove('active'));
      if (!btn.classList.contains('nav-fab')) btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
      setTimeout(() => ChartModule.resizeCharts(), 40);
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
      lblWallet.textContent = 'Wallet / Bank (Received In)';
      lblCat.textContent = 'Category (Income Source)';
      catInput.placeholder = 'e.g. Salary, Sales, Side Hustle';
      btnSave.textContent = 'Save Income';
    } else {
      btnExp.classList.add('active');
      btnInc.classList.remove('active');
      lblWallet.textContent = 'Wallet / Bank (Paid From)';
      lblCat.textContent = 'Category (Expense Type)';
      catInput.placeholder = 'e.g. Food, Transport, Bills';
      btnSave.textContent = 'Save Expense';
    }
  }
  btnInc.addEventListener('click', () => setMode('income'));
  btnExp.addEventListener('click', () => setMode('expense'));

  const txEditIdInput = document.getElementById('tx-edit-id');
  const txFormLabel = document.getElementById('tx-form-label');
  const txCancelEdit = document.getElementById('tx-cancel-edit');

  const resetTxForm = (keepMode) => {
    document.getElementById('tx-form').reset();
    txEditIdInput.value = '';
    txFormLabel.textContent = 'New Transaction';
    txCancelEdit.hidden = true;
    setMode(keepMode || typeInput.value || 'income');
    dateInput.value = UIModule.getLocalDateString();
  };

  txCancelEdit.addEventListener('click', () => resetTxForm(typeInput.value));

  window.startEditTransaction = (id) => {
    const tx = StorageModule.getAll().find(t => String(t.id) === String(id));
    if (!tx) return;
    txEditIdInput.value = tx.id;
    setMode(tx.type);
    dateInput.value = tx.date || UIModule.getLocalDateString();
    document.getElementById('tx-wallet').value = tx.wallet || 'Cash on Hand';
    catInput.value = tx.category || '';
    document.getElementById('tx-amount').value = tx.amount || '';
    document.getElementById('tx-desc').value = tx.description || '';
    txFormLabel.textContent = 'Edit Transaction';
    txCancelEdit.hidden = false;
    btnSave.textContent = tx.type === 'income' ? 'Update Income' : 'Update Expense';

    document.querySelectorAll('[data-nav="money"] .nav-btn').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('#app-money .tab-content').forEach(el => el.classList.remove('active'));
    document.getElementById('tab-add').classList.add('active');
  };

  // Save / Update transaction with double-submit guard
  let isSubmitting = false;
  document.getElementById('tx-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (isSubmitting) return;
    isSubmitting = true;

    try {
      const editId = txEditIdInput.value;
      const mode = typeInput.value;
      const tx = {
        id: editId || Date.now().toString(),
        type: mode,
        wallet: document.getElementById('tx-wallet').value,
        amount: parseFloat(document.getElementById('tx-amount').value),
        category: catInput.value.trim(),
        description: document.getElementById('tx-desc').value.trim(),
        date: dateInput.value || UIModule.getLocalDateString()
      };
      StorageModule.add(tx);
      resetTxForm(mode);
      UIModule.render(StorageModule.getAll());
      if (typeof BudgetModule !== 'undefined') BudgetModule.render();
      if (typeof OverviewModule !== 'undefined') OverviewModule.render();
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

  document.querySelectorAll('#tab-history .pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#tab-history .pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      UIModule.filterType = pill.dataset.filter;
      UIModule.renderHistory(StorageModule.getAll());
    });
  });

  document.getElementById('toggle-history-btn').addEventListener('click', () => {
    UIModule.showAllHistory = !UIModule.showAllHistory;
    UIModule.renderHistory(StorageModule.getAll());
  });

  // Header right sync button & History sync button
  const triggerSync = () => SyncModule.syncAll(true);
  document.getElementById('header-right-btn').addEventListener('click', triggerSync);
  document.getElementById('sync-now-btn').addEventListener('click', triggerSync);

  window.addEventListener('online', () => {
    UIModule.updateStatus();
    triggerSync();
  });
  window.addEventListener('offline', () => UIModule.updateStatus());

  // True PWA Install Detection (hides button once installed or in standalone mode)
  let deferredPrompt = null;
  const installBtn = document.getElementById('install-btn');
  const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  const hideInstallBtn = () => {
    installBtn.hidden = true;
    installBtn.style.display = 'none';
  };

  if (isStandalone()) {
    hideInstallBtn();
  }

  window.addEventListener('beforeinstallprompt', e => {
    if (isStandalone()) {
      hideInstallBtn();
      return;
    }
    e.preventDefault();
    deferredPrompt = e;
    installBtn.hidden = false;
    installBtn.style.display = 'block';
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') hideInstallBtn();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    hideInstallBtn();
  });

  window.matchMedia('(display-mode: standalone)').addEventListener('change', e => {
    if (e.matches) hideInstallBtn();
  });

  // Service Worker
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
});
