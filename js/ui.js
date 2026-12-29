const UIModule = {
  filterType: 'all',
  searchQuery: '',
  showAllHistory: false,
  periodMode: 'month', // 'day' | 'month' | 'all'
  selectedMonth: '',

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  formatMoney(num) {
    return '₱' + Number(num || 0).toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  },

  getLocalDateString() {
    const now = new Date();
    const offsetMs = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offsetMs).toISOString().split('T')[0];
  },

  // Compute live wallets from custom Virtual Cards (with Income/Expense/Loan Payments applied)
  // Falls back to Config.WALLETS if no custom Virtual Cards exist yet.
  getLiveWallets(allTransactions) {
    const txList = allTransactions || StorageModule.getAll();
    const loanPayments = StorageModule.getList(Config.LOAN_PAYMENTS_KEY);
    const cards = StorageModule.getList(Config.CARDS_KEY);

    const deltaMap = {}; // lowercase wallet name -> net delta from transactions & loan payments
    txList.forEach(tx => {
      const name = (tx.wallet || 'Cash on Hand').trim();
      const key = name.toLowerCase();
      const amt = Number(tx.amount) || 0;
      if (!(key in deltaMap)) deltaMap[key] = 0;
      if (tx.type === 'income') deltaMap[key] += amt;
      else deltaMap[key] -= amt;
    });

    loanPayments.forEach(p => {
      const name = (p.wallet || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      const amt = Number(p.amount) || 0;
      if (!(key in deltaMap)) deltaMap[key] = 0;
      deltaMap[key] -= amt;
    });

    if (cards.length) {
      return cards.map(c => {
        const key = (c.name || '').trim().toLowerCase();
        const baseBalance = Number(c.balance) || 0;
        const liveBalance = baseBalance + (deltaMap[key] || 0);
        return {
          id: c.id,
          name: c.name,
          logo: c.logo_url || '',
          last4: c.last4 || '',
          baseBalance,
          balance: liveBalance,
          theme: c.theme || 'aurora'
        };
      });
    }

    return Config.WALLETS.map(name => ({
      id: name,
      name,
      logo: '',
      last4: '',
      baseBalance: 0,
      balance: deltaMap[name.toLowerCase()] || 0,
      theme: 'aurora'
    }));
  },

  populateWalletDropdowns(liveWallets) {
    const wallets = liveWallets || this.getLiveWallets();
    const names = wallets.map(w => w.name);

    ['tx-wallet', 'pay-wallet'].forEach(selId => {
      const sel = document.getElementById(selId);
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML = names.map(n => `<option value="${this.escapeHtml(n)}">${this.escapeHtml(n)}</option>`).join('');
      if (names.includes(prev)) sel.value = prev;
    });
  },

  filterByPeriod(transactions) {
    const today = this.getLocalDateString();
    const activeMonth = this.selectedMonth || today.slice(0, 7);

    if (this.periodMode === 'day') {
      return transactions.filter(tx => String(tx.date || '') === today);
    }
    if (this.periodMode === 'month') {
      return transactions.filter(tx => String(tx.date || '').startsWith(activeMonth));
    }
    return transactions;
  },

  renderWalletIcon(wallet, idx) {
    if (wallet.logo) {
      return `<img src="${this.escapeHtml(wallet.logo)}" alt="${this.escapeHtml(wallet.name)}" class="wallet-logo-img" />`;
    }
    return `<div class="mini-card-icon c${idx % 5}">${this.escapeHtml((wallet.name || '?').charAt(0).toUpperCase())}</div>`;
  },

  render(transactions) {
    const allTransactions = transactions || [];
    const periodTx = this.filterByPeriod(allTransactions);

    let totalIncome = 0;
    let totalExpense = 0;
    const incomeByCat = {};
    const incomeLabels = {};
    const expenseByCat = {};
    const expenseLabels = {};

    periodTx.forEach(tx => {
      const amt = Number(tx.amount) || 0;
      const rawCat = (tx.category || 'Uncategorized').trim();
      const catKey = rawCat.toLowerCase();

      if (tx.type === 'income') {
        totalIncome += amt;
        if (!incomeLabels[catKey]) incomeLabels[catKey] = rawCat;
        const label = incomeLabels[catKey];
        incomeByCat[label] = (incomeByCat[label] || 0) + amt;
      } else {
        totalExpense += amt;
        if (!expenseLabels[catKey]) expenseLabels[catKey] = rawCat;
        const label = expenseLabels[catKey];
        expenseByCat[label] = (expenseByCat[label] || 0) + amt;
      }
    });

    const netBalance = totalIncome - totalExpense;
    document.getElementById('overall-income').textContent = this.formatMoney(totalIncome);
    document.getElementById('overall-expense').textContent = this.formatMoney(totalExpense);
    document.getElementById('overall-balance').textContent = this.formatMoney(netBalance);
    document.getElementById('inc-total').textContent = this.formatMoney(totalIncome);
    document.getElementById('exp-total').textContent = this.formatMoney(totalExpense);

    const periodLabelEl = document.getElementById('overall-period-label');
    if (periodLabelEl) {
      if (this.periodMode === 'day') periodLabelEl.textContent = 'Today';
      else if (this.periodMode === 'month') periodLabelEl.textContent = this.selectedMonth || 'This Month';
      else periodLabelEl.textContent = 'All Time';
    }

    const noteEl = document.getElementById('overall-savings-note');
    if (noteEl) {
      if (totalIncome > 0) {
        const rate = Math.round(((totalIncome - totalExpense) / totalIncome) * 100);
        noteEl.textContent = rate >= 0
          ? `Savings rate: ${rate}% kept this period`
          : `Expenses exceed income by ${Math.abs(rate)}%`;
      } else {
        noteEl.textContent = 'Track income & expenses daily';
      }
    }

    // Sync Live Wallets with Virtual Cards
    const liveWallets = this.getLiveWallets(allTransactions);
    this.populateWalletDropdowns(liveWallets);

    // Horizontal Wallet Cards on Overall tab (Money Tracker)
    document.getElementById('overall-wallet-list').innerHTML = liveWallets.map((w, idx) => `
      <div class="mini-card ${w.balance < 0 ? 'negative' : ''}">
        ${this.renderWalletIcon(w, idx)}
        <strong>${this.formatMoney(w.balance)}</strong>
        <small>${this.escapeHtml(w.name)}</small>
      </div>
    `).join('');

    // Grid Wallet Cards on Income tab
    document.getElementById('wallet-cards').innerHTML = liveWallets.map((w, idx) => `
      <div class="wallet-card ${w.balance < 0 ? 'negative' : ''}">
        <div class="wallet-card-head">
          ${w.logo
            ? `<img src="${this.escapeHtml(w.logo)}" alt="" class="wallet-logo-sm" />`
            : `<span class="wallet-badge-sm c${idx % 5}">${this.escapeHtml((w.name || '?').charAt(0).toUpperCase())}</span>`}
          <small>${this.escapeHtml(w.name)}</small>
        </div>
        <strong>${this.formatMoney(w.balance)}</strong>
      </div>
    `).join('');

    this.renderRank('income-rank-list', incomeByCat, totalIncome, 'income');
    this.renderRank('expense-rank-list', expenseByCat, totalExpense, 'expense');
    this.renderHistory(allTransactions);
    ChartModule.render(totalIncome, totalExpense, incomeByCat, expenseByCat);
  },

  renderRank(elId, dataObj, total, type) {
    const el = document.getElementById(elId);
    if (!el) return;
    const sorted = Object.entries(dataObj).sort((a, b) => b[1] - a[1]);
    if (!sorted.length) {
      el.innerHTML = `<li class="rank-item"><small class="muted-sm">No records yet.</small></li>`;
      return;
    }
    el.innerHTML = sorted.map(([cat, amt]) => {
      const pct = total > 0 ? Math.round((amt / total) * 100) : 0;
      return `
        <li class="rank-item">
          <div class="rank-top">
            <span><strong>${this.escapeHtml(cat)}</strong> (${pct}%)</span>
            <span>${this.formatMoney(amt)}</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill ${type}" style="width:${pct}%"></div>
          </div>
        </li>
      `;
    }).join('');
  },

  renderHistory(transactions) {
    const q = this.searchQuery.toLowerCase();
    const filtered = transactions.filter(t => {
      const matchType = this.filterType === 'all' || t.type === this.filterType;
      const text = `${t.category || ''} ${t.wallet || ''} ${t.description || ''} ${t.date || ''}`.toLowerCase();
      return matchType && text.includes(q);
    });

    const limit = this.showAllHistory ? filtered.length : Config.HISTORY_LIMIT;
    const shown = filtered.slice(0, limit);

    const listEl = document.getElementById('tx-list');
    if (!listEl) return;

    listEl.innerHTML = shown.map(t => `
      <li class="tx-item">
        <div style="flex:1;min-width:0;">
          <strong>${this.escapeHtml(t.category)}</strong>
          <small>${this.escapeHtml(t.date)} • ${this.escapeHtml(t.wallet || 'Cash on Hand')}${t.description ? ' • ' + this.escapeHtml(t.description) : ''}</small>
        </div>
        <div class="tx-right">
          <span class="tx-amt ${t.type === 'income' ? 'income' : 'expense'}">${t.type === 'income' ? '+' : '-'}${this.formatMoney(t.amount)}</span>
          <div class="tx-actions">
            <button type="button" class="btn-mini edit" data-edit-tx="${this.escapeHtml(t.id)}">Edit</button>
            <button type="button" class="btn-mini del" data-del-tx="${this.escapeHtml(t.id)}">Del</button>
          </div>
        </div>
      </li>
    `).join('') || '<li class="tx-item"><small class="muted-sm">No matching records.</small></li>';

    listEl.querySelectorAll('[data-edit-tx]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (typeof window.startEditTransaction === 'function') {
          window.startEditTransaction(btn.dataset.editTx);
        }
      });
    });

    listEl.querySelectorAll('[data-del-tx]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!confirm('Delete this transaction permanently?')) return;
        StorageModule.deleteTx(btn.dataset.delTx);
        SyncModule.syncPending();
        this.render(StorageModule.getAll());
        if (typeof BudgetModule !== 'undefined') BudgetModule.render();
        if (typeof OverviewModule !== 'undefined') OverviewModule.render();
      });
    });

    const toggleBtn = document.getElementById('toggle-history-btn');
    if (toggleBtn) {
      if (filtered.length > Config.HISTORY_LIMIT) {
        toggleBtn.hidden = false;
        toggleBtn.textContent = this.showAllHistory
          ? `Hide (Show latest ${Config.HISTORY_LIMIT})`
          : `Show All (${filtered.length} records)`;
      } else {
        toggleBtn.hidden = true;
      }
    }
  },

  updateStatus(customText, statusClass) {
    const dot = document.getElementById('sync-status');
    if (!dot) return;
    const online = navigator.onLine;
    const state = statusClass || (online ? 'online' : 'offline');
    dot.textContent = '';
    dot.className = `conn-dot ${state}`;
    dot.title = customText || (online ? 'Online' : 'Offline');
    dot.setAttribute('aria-label', dot.title);
  }
};
