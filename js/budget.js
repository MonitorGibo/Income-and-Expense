const BudgetModule = {
  init() {
    const toggleBtn = document.getElementById('open-budget-tab-btn');
    const backBtn = document.getElementById('close-budget-tab-btn');
    const form = document.getElementById('budget-form');
    const cancelBtn = document.getElementById('budget-cancel-edit');

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => this.openTab());
    }
    if (backBtn) {
      backBtn.addEventListener('click', () => this.closeTab());
    }
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => this.resetForm());
    }

    if (form) {
      form.addEventListener('submit', e => {
        e.preventDefault();
        this.saveBudget();
      });
    }

    this.render();
  },

  openTab() {
    document.querySelectorAll('[data-nav="money"] .nav-btn').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('#app-money .tab-content').forEach(el => el.classList.remove('active'));
    document.getElementById('tab-budget').classList.add('active');
    this.render();
  },

  closeTab() {
    document.querySelectorAll('#app-money .tab-content').forEach(el => el.classList.remove('active'));
    document.getElementById('tab-overall').classList.add('active');
    const homeBtn = document.querySelector('[data-nav="money"] [data-tab="tab-overall"]');
    if (homeBtn) homeBtn.classList.add('active');
    setTimeout(() => ChartModule.resizeCharts(), 40);
  },

  getBudgets() {
    return StorageModule.getList(Config.BUDGETS_KEY);
  },

  saveBudget() {
    const editId = document.getElementById('budget-edit-id').value;
    const name = document.getElementById('budget-name').value.trim();
    const amount = parseFloat(document.getElementById('budget-amount').value) || 0;
    const dueDayRaw = document.getElementById('budget-due-day').value;
    const due_day = dueDayRaw ? Math.min(31, Math.max(1, parseInt(dueDayRaw, 10))) : null;
    const notes = document.getElementById('budget-notes').value.trim();

    if (!name || amount <= 0) return;

    const list = this.getBudgets();
    const id = editId || 'bud_' + Date.now();
    const item = { id, name, amount, due_day, notes };

    if (editId) {
      const idx = list.findIndex(b => String(b.id) === String(editId));
      if (idx !== -1) list[idx] = item;
      else list.unshift(item);
      StorageModule.saveList(Config.BUDGETS_KEY, list);
    } else {
      StorageModule.addToList(Config.BUDGETS_KEY, item);
    }

    StorageModule.queueOp(Config.BUDGETS_TABLE, 'upsert', item);
    SyncModule.syncPending();
    this.resetForm();
    this.render();
  },

  editBudget(id) {
    const b = this.getBudgets().find(item => String(item.id) === String(id));
    if (!b) return;
    document.getElementById('budget-edit-id').value = b.id;
    document.getElementById('budget-name').value = b.name;
    document.getElementById('budget-amount').value = b.amount;
    document.getElementById('budget-due-day').value = b.due_day || '';
    document.getElementById('budget-notes').value = b.notes || '';
    document.getElementById('budget-save-btn').textContent = 'Update Budget Plan';
    document.getElementById('budget-cancel-edit').hidden = false;
    document.getElementById('budget-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
  },

  deleteBudget(id) {
    if (!confirm('Delete this budget plan?')) return;
    StorageModule.deleteFromList(Config.BUDGETS_KEY, id);
    StorageModule.queueOp(Config.BUDGETS_TABLE, 'delete', { id });
    SyncModule.syncPending();
    this.render();
  },

  payBillNow(id) {
    const b = this.getBudgets().find(item => String(item.id) === String(id));
    if (!b) return;
    const wallets = UIModule.getLiveWallets();
    const defaultWallet = wallets[0]?.name || 'Cash on Hand';
    const amtStr = prompt(`Pay "${b.name}" (Wallet: ${defaultWallet}). Confirm amount:`, String(b.amount));
    if (amtStr === null) return;
    const amt = parseFloat(amtStr);
    if (!amt || amt <= 0) return;

    const tx = {
      id: Date.now().toString(),
      type: 'expense',
      wallet: defaultWallet,
      amount: amt,
      category: b.name,
      description: b.notes ? `Scheduled bill • ${b.notes}` : 'Scheduled bill payment',
      date: UIModule.getLocalDateString()
    };
    StorageModule.add(tx);
    UIModule.render(StorageModule.getAll());
    if (typeof OverviewModule !== 'undefined') OverviewModule.render();
    this.render();
    SyncModule.syncPending();
  },

  resetForm() {
    document.getElementById('budget-form').reset();
    document.getElementById('budget-edit-id').value = '';
    document.getElementById('budget-save-btn').textContent = 'Save Budget Plan';
    document.getElementById('budget-cancel-edit').hidden = true;
  },

  getDueStatus(dueDay, spent, limit, activeMonth) {
    if (spent >= limit && limit > 0) return { label: 'Paid / Full', cls: 'paid' };
    if (!dueDay) return { label: 'Flexible', cls: 'flex' };

    const today = UIModule.getLocalDateString();
    const [y, m] = activeMonth.split('-').map(Number);
    const maxDay = new Date(y, m, 0).getDate();
    const clampedDay = Math.min(dueDay, maxDay);
    const dueDateStr = `${y}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;

    const diffMs = new Date(dueDateStr + 'T00:00:00') - new Date(today + 'T00:00:00');
    const diffDays = Math.round(diffMs / 86400000);

    if (diffDays < 0) return { label: `Overdue (${Math.abs(diffDays)}d)`, cls: 'overdue' };
    if (diffDays === 0) return { label: 'Due Today', cls: 'due-soon' };
    if (diffDays <= 5) return { label: `Due in ${diffDays}d`, cls: 'due-soon' };
    return { label: `Due ${dueDateStr}`, cls: 'upcoming' };
  },

  render() {
    const budgets = this.getBudgets();
    const today = UIModule.getLocalDateString();
    const activeMonth = UIModule.selectedMonth || today.slice(0, 7);

    // Update datalist on Money Tracker Add Expense category input so budget names autocomplete
    const catList = document.getElementById('tx-category-list');
    if (catList) {
      catList.innerHTML = budgets.map(b => `<option value="${UIModule.escapeHtml(b.name)}"></option>`).join('');
    }

    // Sum matching Money Tracker expenses for the active month
    const spentMap = {};
    StorageModule.getAll().forEach(tx => {
      if (tx.type !== 'expense') return;
      if (!String(tx.date || '').startsWith(activeMonth)) return;
      const key = (tx.category || '').trim().toLowerCase();
      spentMap[key] = (spentMap[key] || 0) + (Number(tx.amount) || 0);
    });

    let totalPlanned = 0;
    let totalSpent = 0;

    budgets.forEach(b => {
      totalPlanned += Number(b.amount) || 0;
      totalSpent += spentMap[(b.name || '').trim().toLowerCase()] || 0;
    });

    const totalRemaining = totalPlanned - totalSpent;
    const sumPlannedEl = document.getElementById('bud-total-planned');
    const sumSpentEl = document.getElementById('bud-total-spent');
    const sumLeftEl = document.getElementById('bud-total-left');
    const monthBadge = document.getElementById('bud-month-label');

    if (sumPlannedEl) sumPlannedEl.textContent = UIModule.formatMoney(totalPlanned);
    if (sumSpentEl) sumSpentEl.textContent = UIModule.formatMoney(totalSpent);
    if (sumLeftEl) {
      sumLeftEl.textContent = UIModule.formatMoney(totalRemaining);
      sumLeftEl.style.color = totalRemaining < 0 ? '#fb7185' : '#34d399';
    }
    if (monthBadge) monthBadge.textContent = activeMonth;

    // Quick summary strip on Money Tracker Home
    const homeBadge = document.getElementById('budget-home-pill');
    if (homeBadge) {
      homeBadge.textContent = budgets.length
        ? `Budget: ${UIModule.formatMoney(Math.max(0, totalRemaining))} left`
        : '+ Budget Plan';
    }

    const listEl = document.getElementById('budget-list');
    if (!listEl) return;

    if (!budgets.length) {
      listEl.innerHTML = `<li class="tx-item"><small class="muted-sm">No budget plans yet. Add bills, allowance, or utilities below to auto-deduct expenses.</small></li>`;
      return;
    }

    // Sort by due day ascending
    const sorted = [...budgets].sort((a, b) => (a.due_day || 99) - (b.due_day || 99));

    listEl.innerHTML = sorted.map(b => {
      const limit = Number(b.amount) || 0;
      const spent = spentMap[(b.name || '').trim().toLowerCase()] || 0;
      const left = limit - spent;
      const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
      const due = this.getDueStatus(b.due_day, spent, limit, activeMonth);
      const isOver = left < 0;

      return `
        <li class="budget-card">
          <div class="row-between">
            <div>
              <strong>${UIModule.escapeHtml(b.name)}</strong>
              <span class="due-badge ${due.cls}">${UIModule.escapeHtml(due.label)}</span>
            </div>
            <div class="align-right">
              <span class="tx-amt ${isOver ? 'expense' : 'income'}">${UIModule.formatMoney(left)} left</span>
            </div>
          </div>
          <small class="muted-xs" style="margin-top:4px;">Spent ${UIModule.formatMoney(spent)} / ${UIModule.formatMoney(limit)} (${pct}%)${b.notes ? ' • ' + UIModule.escapeHtml(b.notes) : ''}</small>
          <div class="bar-bg" style="margin:8px 0;">
            <div class="bar-fill ${isOver ? 'expense' : 'income'}" style="width:${pct}%"></div>
          </div>
          <div class="tx-actions">
            <button type="button" class="btn-mini pay" data-pay-bud="${UIModule.escapeHtml(b.id)}">Pay Bill</button>
            <button type="button" class="btn-mini edit" data-edit-bud="${UIModule.escapeHtml(b.id)}">Edit</button>
            <button type="button" class="btn-mini del" data-del-bud="${UIModule.escapeHtml(b.id)}">Del</button>
          </div>
        </li>
      `;
    }).join('');

    listEl.querySelectorAll('[data-pay-bud]').forEach(btn => {
      btn.addEventListener('click', () => this.payBillNow(btn.dataset.payBud));
    });
    listEl.querySelectorAll('[data-edit-bud]').forEach(btn => {
      btn.addEventListener('click', () => this.editBudget(btn.dataset.editBud));
    });
    listEl.querySelectorAll('[data-del-bud]').forEach(btn => {
      btn.addEventListener('click', () => this.deleteBudget(btn.dataset.delBud));
    });
  }
};
