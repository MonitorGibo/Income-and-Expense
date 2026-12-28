const UIModule = {
  render(transactions) {
    const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const expense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

    document.getElementById('total-income').textContent = `₱${income.toFixed(2)}`;
    document.getElementById('total-expense').textContent = `₱${expense.toFixed(2)}`;
    document.getElementById('total-balance').textContent = `₱${(income - expense).toFixed(2)}`;

    const listEl = document.getElementById('tx-list');
    listEl.innerHTML = transactions.map(t => `
      <li class="tx-item">
        <div>
          <strong>${t.category}</strong>
          <small>${t.date}${t.description ? ' • ' + t.description : ''}</small>
        </div>
        <span class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '-'}₱${Number(t.amount).toFixed(2)}</span>
      </li>
    `).join('') || '<li class="tx-item"><small>Wala pang record.</small></li>';

    ChartModule.render(transactions);
  },
  updateStatus() {
    const badge = document.getElementById('sync-status');
    const online = navigator.onLine;
    badge.textContent = online ? 'Online • Auto-Sync' : 'Offline Mode';
    badge.className = `badge ${online ? 'online' : 'offline'}`;
  }
};
