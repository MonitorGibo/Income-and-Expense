const MenuModule = {
  currentApp: 'money',

  init() {
    const overlay = document.getElementById('app-menu-overlay');
    const leftBtn = document.getElementById('header-left-btn');
    const closeBtn = document.getElementById('close-menu-btn');
    const farmMenuBtn = document.getElementById('farm-open-menu-btn');

    // Always open the Menu drawer directly on all workspaces
    leftBtn.addEventListener('click', () => this.openMenu());

    closeBtn.addEventListener('click', () => this.closeMenu());
    if (farmMenuBtn) farmMenuBtn.addEventListener('click', () => this.openMenu());

    overlay.addEventListener('click', e => {
      if (e.target === overlay) this.closeMenu();
    });

    document.querySelectorAll('.menu-card').forEach(card => {
      card.addEventListener('click', () => {
        this.switchApp(card.dataset.app);
        this.closeMenu();
      });
    });
  },

  openMenu() {
    document.getElementById('app-menu-overlay').hidden = false;
  },

  closeMenu() {
    document.getElementById('app-menu-overlay').hidden = true;
  },

  switchApp(appName) {
    this.currentApp = appName;

    document.querySelectorAll('.workspace').forEach(ws => ws.classList.remove('active'));
    document.querySelectorAll('.menu-card').forEach(card => {
      card.classList.toggle('active', card.dataset.app === appName);
    });

    const target = document.getElementById(`app-${appName}`);
    if (target) target.classList.add('active');

    const titleEl = document.getElementById('header-title');
    document.getElementById('header-left-icon').textContent = '☰';

    if (appName === 'overview') {
      titleEl.textContent = 'Overall Summary';
      OverviewModule.render();
      setTimeout(() => OverviewModule.resizeChart(), 50);
    } else if (appName === 'money') {
      titleEl.textContent = 'Money Tracker';
      setTimeout(() => ChartModule.resizeCharts(), 50);
    } else if (appName === 'loans') {
      titleEl.textContent = 'Loan Monitoring';
      LoansModule.render();
      setTimeout(() => LoansModule.resizeChart(), 50);
    } else if (appName === 'farm') {
      titleEl.textContent = 'Farm Monitoring';
      FarmModule.render();
      setTimeout(() => FarmModule.resizeCharts(), 50);
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }
};
