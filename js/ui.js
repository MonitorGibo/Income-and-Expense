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

  render(transactions) {
    const allTransactions = transactions || [];
    const periodTx = this.filterByPeriod(allTransactions);

    let totalIncome = 0;
    let totalExpense = 0;
    const incomeByCat = {};
    const incomeLabels = {};
    const expenseByCat = {};
    const expenseLabels = {};

    // Wallet balances always reflect all-time live money
    const walletBalances = {};
    Config.WALLETS.forEach(w => (walletBalances[w] = 0));

    allTransactions.forEach(tx => {
      const amt = Number(tx.amount) || 0;
      const wallet = tx.wallet || 'Cash on Hand';
      if (!(wallet in walletBalances)) walletBalances[wallet] = 0;
      if (tx.type === 'income') walletBalances[wallet] += amt;
      else walletBalances[wallet] -= amt;
    });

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

    // Horizontal Wallet Cards on Overall tab
    const entries = Object.entries(walletBalances);
    document.getElementById('overall-wallet-list').innerHTML = entries.map(([name, bal], idx) => `
      <div class="mini-card ${bal < 0 ? 'negative' : ''}">
        <div class="mini-card-icon c${idx % 5}">${this.escapeHtml(name.charAt(0).toUpperCase())}</div>
        <strong>${this.formatMoney(bal)}</strong>
        <small>${this.escapeHtml(name)}</small>
      </div>
    `).join('');

    // Grid Wallet Cards on Income tab
    document.getElementById('wallet-cards').innerHTML = entries.map(([name, bal]) => `
      <div class="wallet-card ${bal < 0 ? 'negative' : ''}">
        <small>${this.escapeHtml(name)}</small>
        <strong>${this.formatMoney(bal)}</strong>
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
        <div>
          <strong>${this.escapeHtml(t.category)}</strong>
          <small>${this.escapeHtml(t.date)} • ${this.escapeHtml(t.wallet || 'Cash on Hand')}${t.description ? ' • ' + this.escapeHtml(t.description) : ''}</small>
        </div>
        <span class="tx-amt ${t.type === 'income' ? 'income' : 'expense'}">${t.type === 'income' ? '+' : '-'}${this.formatMoney(t.amount)}</span>
      </li>
    `).join('') || '<li class="tx-item"><small class="muted-sm">No matching records.</small></li>';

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
    const badge = document.getElementById('sync-status');
    if (!badge) return;
    if (customText) {
      badge.textContent = customText;
      badge.className = `status-dot ${statusClass || 'online'}`;
      return;
    }
    const online = navigator.onLine;
    const pending = StorageModule.getQueue().length + StorageModule.getSyncOps().length;
    if (online) {
      badge.textContent = pending ? `Online • Pending: ${pending}` : 'Online • Auto-Sync';
      badge.className = 'status-dot online';
    } else {
      badge.textContent = pending ? `Offline (${pending} pending)` : 'Offline Mode';
      badge.className = 'status-dot offline';
    }
  }
};
