const UIModule = {
  filterType: 'all',
  searchQuery: '',
  showAllHistory: false,

  formatMoney(num) {
    return '₱' + Number(num || 0).toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  },

  render(transactions) {
    let totalIncome = 0;
    let totalExpense = 0;
    const walletBalances = {};
    const incomeByCat = {};
    const expenseByCat = {};

    Config.WALLETS.forEach(w => walletBalances[w] = 0);

    transactions.forEach(tx => {
      const amt = Number(tx.amount) || 0;
      const wallet = tx.wallet || 'Cash on Hand';
      if (!(wallet in walletBalances)) walletBalances[wallet] = 0;

      if (tx.type === 'income') {
        totalIncome += amt;
        walletBalances[wallet] += amt;
        incomeByCat[tx.category] = (incomeByCat[tx.category] || 0) + amt;
      } else {
        totalExpense += amt;
        walletBalances[wallet] -= amt;
        expenseByCat[tx.category] = (expenseByCat[tx.category] || 0) + amt;
      }
    });

    // Overall Totals
    document.getElementById('overall-income').textContent = this.formatMoney(totalIncome);
    document.getElementById('overall-expense').textContent = this.formatMoney(totalExpense);
    document.getElementById('overall-balance').textContent = this.formatMoney(totalIncome - totalExpense);
    document.getElementById('inc-total').textContent = this.formatMoney(totalIncome);
    document.getElementById('exp-total').textContent = this.formatMoney(totalExpense);

    // Wallet Cards (Income Dashboard & Overall Quick View)
    const walletHtml = Object.entries(walletBalances).map(([name, bal]) => `
      <div class="wallet-card ${bal < 0 ? 'negative' : ''}">
        <small>${name}</small>
        <strong>${this.formatMoney(bal)}</strong>
      </div>
    `).join('');
    document.getElementById('wallet-cards').innerHTML = walletHtml;
    document.getElementById('overall-wallet-list').innerHTML = walletHtml;

    // Income Rank (Malaki Pababa)
    this.renderRank('income-rank-list', incomeByCat, totalIncome, 'income');

    // Expense Rank (Malaki Pababa)
    this.renderRank('expense-rank-list', expenseByCat, totalExpense, 'expense');

    // History with Search + Filter + Auto-hide 30
    this.renderHistory(transactions);

    // Charts
    ChartModule.render(totalIncome, totalExpense, incomeByCat, expenseByCat);
  },

  renderRank(elId, dataObj, total, type) {
    const el = document.getElementById(elId);
    const sorted = Object.entries(dataObj).sort((a, b) => b[1] - a[1]);
    if (!sorted.length) {
      el.innerHTML = `<li class="rank-item"><small style="color:var(--muted)">Wala pang record.</small></li>`;
      return;
    }
    el.innerHTML = sorted.map(([cat, amt]) => {
      const pct = total > 0 ? Math.round((amt / total) * 100) : 0;
      return `
        <li class="rank-item">
          <div class="rank-top">
            <span><strong>${cat}</strong> (${pct}%)</span>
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
      const text = `${t.category} ${t.wallet || ''} ${t.description || ''} ${t.date}`.toLowerCase();
      return matchType && text.includes(q);
    });

    const limit = this.showAllHistory ? filtered.length : Config.HISTORY_LIMIT;
    const shown = filtered.slice(0, limit);

    const listEl = document.getElementById('tx-list');
    listEl.innerHTML = shown.map(t => `
      <li class="tx-item">
        <div>
          <strong>${t.category}</strong>
          <small>${t.date} • ${t.wallet || 'Cash on Hand'}${t.description ? ' • ' + t.description : ''}</small>
        </div>
        <span class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '-'}${this.formatMoney(t.amount)}</span>
      </li>
    `).join('') || '<li class="tx-item"><small>Walang nahanap na record.</small></li>';

    const toggleBtn = document.getElementById('toggle-history-btn');
    if (filtered.length > Config.HISTORY_LIMIT) {
      toggleBtn.hidden = false;
      toggleBtn.textContent = this.showAllHistory
        ? 'I-hide (Ipakita lang ang 30)'
        : `Ipakita Lahat (${filtered.length} records)`;
    } else {
      toggleBtn.hidden = true;
    }
  },

  updateStatus() {
    const badge = document.getElementById('sync-status');
    const online = navigator.onLine;
    badge.textContent = online ? 'Online • Auto-Sync' : 'Offline Mode';
    badge.className = `badge ${online ? 'online' : 'offline'}`;
  }
};
