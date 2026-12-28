document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('tx-date').valueAsDate = new Date();
  UIModule.updateStatus();
  UIModule.render(StorageModule.getAll());

  // Tab navigation
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn, .tab-content').forEach(el => el.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });

  // Save transaction
  document.getElementById('tx-form').addEventListener('submit', async e => {
    e.preventDefault();
    const tx = {
      id: Date.now().toString(),
      type: document.getElementById('tx-type').value,
      amount: parseFloat(document.getElementById('tx-amount').value),
      category: document.getElementById('tx-category').value.trim(),
      description: document.getElementById('tx-desc').value.trim(),
      date: document.getElementById('tx-date').value
    };
    StorageModule.add(tx);
    e.target.reset();
    document.getElementById('tx-date').valueAsDate = new Date();
    UIModule.render(StorageModule.getAll());
    await SyncModule.syncPending();
  });

  // Auto-sync when data/internet returns
  window.addEventListener('online', () => {
    UIModule.updateStatus();
    SyncModule.syncPending();
  });
  window.addEventListener('offline', UIModule.updateStatus);
  document.getElementById('sync-now-btn').addEventListener('click', () => SyncModule.syncPending());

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

  // Register Service Worker
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
});
