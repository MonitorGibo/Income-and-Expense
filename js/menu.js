const MenuModule = {
  currentApp: 'money',

  init() {
    const overlay = document.getElementById('app-menu-overlay');
    const leftBtn = document.getElementById('header-left-btn');
    const closeBtn = document.getElementById('close-menu-btn');
    const farmMenuBtn = document.getElementById('farm-open-menu-btn');

    leftBtn.addEventListener('click', () => {
      if (this.currentApp === 'money') {
        this.openMenu();
      } else {
        this.switchApp('money');
      }
    });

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
    const leftIcon = document.getElementById('header-left-icon');

    if (appName === 'money') {
      titleEl.textContent = 'Money Tracker';
      leftIcon.textContent = '☰';
      setTimeout(() => ChartModule.resizeCharts(), 50);
    } else if (appName === 'loans') {
      titleEl.textContent = 'Loan Monitoring';
      leftIcon.textContent = '‹';
      LoansModule.render();
      setTimeout(() => LoansModule.resizeChart(), 50);
    } else if (appName === 'farm') {
      titleEl.textContent = 'Farm Monitoring';
      leftIcon.textContent = '‹';
      FarmModule.render();
      setTimeout(() => FarmModule.resizeCharts(), 50);
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }
};
