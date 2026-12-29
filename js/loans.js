const LoansModule = {
  schedFilter: 'upcoming',
  progressChart: null,

  init() {
    const startInput = document.getElementById('loan-start-date');
    const payDateInput = document.getElementById('pay-date');
    const today = UIModule.getLocalDateString();
    if (startInput) startInput.value = today;
    if (payDateInput) payDateInput.value = today;

    // Loan bottom nav tabs
    document.querySelectorAll('[data-loan-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-loan-tab]').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.loan-tab').forEach(t => t.classList.remove('active'));
        if (!btn.classList.contains('nav-fab')) btn.classList.add('active');
        document.getElementById(btn.dataset.loanTab).classList.add('active');
        if (btn.dataset.loanTab === 'loan-tab-overview') {
          setTimeout(() => this.resizeChart(), 40);
        }
      });
    });

    // Toggle New Loan vs Record Payment
    const btnNew = document.getElementById('btn-loan-mode-new');
    const btnPay = document.getElementById('btn-loan-mode-pay');
    const formNew = document.getElementById('loan-form');
    const formPay = document.getElementById('loan-pay-form');

    btnNew.addEventListener('click', () => {
      btnNew.classList.add('active');
      btnPay.classList.remove('active');
      formNew.hidden = false;
      formPay.hidden = true;
    });

    btnPay.addEventListener('click', () => {
      btnPay.classList.add('active');
      btnNew.classList.remove('active');
      formNew.hidden = true;
      formPay.hidden = false;
      this.populateLoanDropdown();
    });

    // Schedule filter pills
    document.querySelectorAll('.loan-sched-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.loan-sched-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        this.schedFilter = pill.dataset.sched;
        this.render();
      });
    });

    // Save New Loan
    formNew.addEventListener('submit', e => {
      e.preventDefault();
      const loan = {
        id: 'loan_' + Date.now(),
        name: document.getElementById('loan-name').value.trim(),
        total_amount: parseFloat(document.getElementById('loan-total').value) || 0,
        terms: parseInt(document.getElementById('loan-terms').value, 10) || 1,
        frequency: document.getElementById('loan-freq').value,
        start_date: startInput.value || UIModule.getLocalDateString(),
        notes: document.getElementById('loan-notes').value.trim()
      };
      StorageModule.addToList(Config.LOANS_KEY, loan);
      StorageModule.queueOp(Config.LOANS_TABLE, 'upsert', loan);
      SyncModule.syncPending();
      formNew.reset();
      startInput.value = UIModule.getLocalDateString();
      document.getElementById('loan-terms').value = 6;
      this.render();
      this.goTab('loan-tab-overview');
    });

    // Record Manual Payment
    formPay.addEventListener('submit', e => {
      e.preventDefault();
      const loanId = document.getElementById('pay-loan-id').value;
      const loan = this.getLoans().find(l => l.id === loanId);
      if (!loan) return;

      const payment = {
        id: 'pay_' + Date.now(),
        loan_id: loanId,
        loan_name: loan.name,
        amount: parseFloat(document.getElementById('pay-amount').value) || 0,
        date: payDateInput.value || UIModule.getLocalDateString(),
        wallet: document.getElementById('pay-wallet').value,
        schedule_index: null,
        notes: document.getElementById('pay-notes').value.trim()
      };
      StorageModule.addToList(Config.LOAN_PAYMENTS_KEY, payment);
      StorageModule.queueOp(Config.LOAN_PAYMENTS_TABLE, 'upsert', payment);
      SyncModule.syncPending();
      formPay.reset();
      payDateInput.value = UIModule.getLocalDateString();
      this.render();
      this.goTab('loan-tab-overview');
    });

    this.render();
  },

  goTab(tabId) {
    document.querySelectorAll('[data-loan-tab]').forEach(b => {
      b.classList.toggle('active', b.dataset.loanTab === tabId && !b.classList.contains('nav-fab'));
    });
    document.querySelectorAll('.loan-tab').forEach(t => {
      t.classList.toggle('active', t.id === tabId);
    });
    if (tabId === 'loan-tab-overview') setTimeout(() => this.resizeChart(), 40);
  },

  getLoans() {
    return StorageModule.getList(Config.LOANS_KEY);
  },

  getPayments() {
    return StorageModule.getList(Config.LOAN_PAYMENTS_KEY);
  },

  addInterval(dateStr, index, freq) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    if (freq === 'weekly') dt.setDate(dt.getDate() + 7 * index);
    else if (freq === 'biweekly') dt.setDate(dt.getDate() + 15 * index);
    else dt.setMonth(dt.getMonth() + index);
    const offsetMs = dt.getTimezoneOffset() * 60000;
    return new Date(dt.getTime() - offsetMs).toISOString().split('T')[0];
  },

  buildSchedule(loans, payments) {
    const today = UIModule.getLocalDateString();
    const paidByLoanTotal = {};
    const paidSlotSet = new Set();

    payments.forEach(p => {
      paidByLoanTotal[p.loan_id] = (paidByLoanTotal[p.loan_id] || 0) + (Number(p.amount) || 0);
      if (p.schedule_index !== null && p.schedule_index !== undefined) {
        paidSlotSet.add(`${p.loan_id}_${p.schedule_index}`);
      }
    });

    const schedule = [];
    loans.forEach(loan => {
      const terms = Math.max(1, parseInt(loan.terms, 10) || 1);
      const installment = (Number(loan.total_amount) || 0) / terms;
      const totalPaid = paidByLoanTotal[loan.id] || 0;
      const coveredCount = Math.floor((totalPaid + 0.01) / installment);

      for (let i = 0; i < terms; i++) {
        const dueDate = this.addInterval(loan.start_date, i, loan.frequency);
        const isPaid = paidSlotSet.has(`${loan.id}_${i}`) || i < coveredCount;
        const isOverdue = !isPaid && dueDate < today;
        schedule.push({
          loan_id: loan.id,
          loan_name: loan.name,
          index: i,
          label: `${i + 1}/${terms}`,
          due_date: dueDate,
          amount: installment,
          status: isPaid ? 'paid' : (isOverdue ? 'overdue' : 'upcoming')
        });
      }
    });

    return schedule.sort((a, b) => a.due_date.localeCompare(b.due_date));
  },

  markSchedulePaid(loanId, idx, amount, loanName) {
    const payment = {
      id: 'pay_' + Date.now(),
      loan_id: loanId,
      loan_name: loanName,
      amount: Number(amount),
      date: UIModule.getLocalDateString(),
      wallet: 'GCash',
      schedule_index: idx,
      notes: `Installment #${idx + 1}`
    };
    StorageModule.addToList(Config.LOAN_PAYMENTS_KEY, payment);
    StorageModule.queueOp(Config.LOAN_PAYMENTS_TABLE, 'upsert', payment);
    SyncModule.syncPending();
    this.render();
  },

  deleteLoan(loanId) {
    if (!confirm('Delete this loan and its payment records?')) return;
    const deletedPayments = this.getPayments().filter(p => p.loan_id === loanId);
    StorageModule.deleteFromList(Config.LOANS_KEY, loanId);
    StorageModule.queueOp(Config.LOANS_TABLE, 'delete', { id: loanId });
    const remainingPayments = this.getPayments().filter(p => p.loan_id !== loanId);
    StorageModule.saveList(Config.LOAN_PAYMENTS_KEY, remainingPayments);
    deletedPayments.forEach(p => StorageModule.queueOp(Config.LOAN_PAYMENTS_TABLE, 'delete', { id: p.id }));
    SyncModule.syncPending();
    this.render();
  },

  populateLoanDropdown() {
    const sel = document.getElementById('pay-loan-id');
    if (!sel) return;
    const loans = this.getLoans();
    if (!loans.length) {
      sel.innerHTML = `<option value="">Add a loan first</option>`;
      return;
    }
    sel.innerHTML = loans.map(l => `<option value="${UIModule.escapeHtml(l.id)}">${UIModule.escapeHtml(l.name)}</option>`).join('');
  },

  render() {
    const loans = this.getLoans();
    const payments = this.getPayments();
    const schedule = this.buildSchedule(loans, payments);

    let totalPayable = 0;
    let totalPaid = 0;
    const paidPerLoan = {};

    loans.forEach(l => (totalPayable += Number(l.total_amount) || 0));
    payments.forEach(p => {
      const amt = Number(p.amount) || 0;
      totalPaid += amt;
      paidPerLoan[p.loan_id] = (paidPerLoan[p.loan_id] || 0) + amt;
    });

    const remaining = Math.max(0, totalPayable - totalPaid);
    const pct = totalPayable > 0 ? Math.min(100, Math.round((totalPaid / totalPayable) * 100)) : 0;
    const activeLoansCount = loans.filter(l => (Number(l.total_amount) - (paidPerLoan[l.id] || 0)) > 0.01).length;

    document.getElementById('loan-total-remaining').textContent = UIModule.formatMoney(remaining);
    document.getElementById('loan-total-paid').textContent = UIModule.formatMoney(totalPaid);
    document.getElementById('loan-total-amount').textContent = UIModule.formatMoney(totalPayable);
    document.getElementById('loan-active-count').textContent = `${activeLoansCount} Active`;
    document.getElementById('loan-overall-bar').style.width = `${pct}%`;
    document.getElementById('loan-paid-pct').textContent = `${pct}%`;

    const nextDue = schedule.find(s => s.status !== 'paid');
    const dueBadge = document.getElementById('loan-next-due-badge');
    if (dueBadge) {
      dueBadge.textContent = nextDue ? `Next: ${nextDue.due_date}` : (loans.length ? 'All Paid!' : 'No Due Dates');
    }

    // Upcoming list on Overview (top 5 unpaid)
    const unpaid = schedule.filter(s => s.status !== 'paid').slice(0, 5);
    document.getElementById('loan-upcoming-list').innerHTML = unpaid.length
      ? unpaid.map(s => this.scheduleItemHtml(s)).join('')
      : `<li class="tx-item"><small class="muted-sm">No upcoming loan payments.</small></li>`;

    // Filtered Schedule tab
    const filteredSched = schedule.filter(s => s.status === this.schedFilter);
    document.getElementById('loan-schedule-list').innerHTML = filteredSched.length
      ? filteredSched.map(s => this.scheduleItemHtml(s)).join('')
      : `<li class="tx-item"><small class="muted-sm">No ${this.schedFilter} payments.</small></li>`;

    // Active Loans tab
    document.getElementById('loan-cards-list').innerHTML = loans.length
      ? loans.map(l => {
          const paid = paidPerLoan[l.id] || 0;
          const bal = Math.max(0, Number(l.total_amount) - paid);
          const lPct = Number(l.total_amount) > 0 ? Math.min(100, Math.round((paid / Number(l.total_amount)) * 100)) : 0;
          return `
            <li class="tx-item">
              <div style="flex:1">
                <strong>${UIModule.escapeHtml(l.name)}</strong>
                <small>Paid ${UIModule.formatMoney(paid)} / ${UIModule.formatMoney(l.total_amount)} (${lPct}%)</small>
                <small>${l.terms} terms • ${UIModule.escapeHtml(l.frequency)}${l.notes ? ' • ' + UIModule.escapeHtml(l.notes) : ''}</small>
              </div>
              <div class="tx-right">
                <span class="tx-amt ${bal > 0 ? 'expense' : 'paid'}">${bal > 0 ? UIModule.formatMoney(bal) : 'Paid Off'}</span>
                <button type="button" class="btn-mini del" data-del-loan="${UIModule.escapeHtml(l.id)}">Delete</button>
              </div>
            </li>
          `;
        }).join('')
      : `<li class="tx-item"><small class="muted-sm">No loans added yet. Tap + to add one.</small></li>`;

    // Payment History tab
    document.getElementById('loan-payment-list').innerHTML = payments.length
      ? payments.map(p => `
          <li class="tx-item">
            <div>
              <strong>${UIModule.escapeHtml(p.loan_name || 'Loan Payment')}</strong>
              <small>${UIModule.escapeHtml(p.date)} • ${UIModule.escapeHtml(p.wallet || 'Cash')}${p.notes ? ' • ' + UIModule.escapeHtml(p.notes) : ''}</small>
            </div>
            <div class="tx-right">
              <span class="tx-amt paid">-${UIModule.formatMoney(p.amount)}</span>
              <button type="button" class="btn-mini del" data-del-pay="${UIModule.escapeHtml(p.id)}">Del</button>
            </div>
          </li>
        `).join('')
      : `<li class="tx-item"><small class="muted-sm">No payments recorded yet.</small></li>`;

    // Wire dynamic buttons
    document.querySelectorAll('[data-mark-paid]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.markSchedulePaid(
          btn.dataset.loanId,
          parseInt(btn.dataset.idx, 10),
          parseFloat(btn.dataset.amt),
          btn.dataset.name
        );
      });
    });

    document.querySelectorAll('[data-del-loan]').forEach(btn => {
      btn.addEventListener('click', () => this.deleteLoan(btn.dataset.delLoan));
    });

    document.querySelectorAll('[data-del-pay]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!confirm('Delete this loan payment record?')) return;
        const pid = btn.dataset.delPay;
        StorageModule.deleteFromList(Config.LOAN_PAYMENTS_KEY, pid);
        StorageModule.queueOp(Config.LOAN_PAYMENTS_TABLE, 'delete', { id: pid });
        SyncModule.syncPending();
        this.render();
        UIModule.render(StorageModule.getAll());
        if (typeof OverviewModule !== 'undefined') OverviewModule.render();
      });
    });

    this.populateLoanDropdown();
    this.renderChart(totalPaid, remaining);
  },

  scheduleItemHtml(s) {
    const badge = s.status === 'paid'
      ? `<span class="tx-amt paid">Paid</span>`
      : `<button type="button" class="btn-mini pay" data-mark-paid="1" data-loan-id="${UIModule.escapeHtml(s.loan_id)}" data-idx="${s.index}" data-amt="${s.amount}" data-name="${UIModule.escapeHtml(s.loan_name)}">Mark Paid</button>`;
    return `
      <li class="tx-item">
        <div>
          <strong>${UIModule.escapeHtml(s.loan_name)} <span class="muted-sm">(${s.label})</span></strong>
          <small>Due: ${UIModule.escapeHtml(s.due_date)}${s.status === 'overdue' ? ' • Overdue' : ''}</small>
        </div>
        <div class="tx-right">
          <span class="tx-amt ${s.status === 'overdue' ? 'overdue' : ''}">${UIModule.formatMoney(s.amount)}</span>
          ${badge}
        </div>
      </li>
    `;
  },

  renderChart(paid, remaining) {
    if (typeof Chart === 'undefined') return;
    const el = document.getElementById('loanProgressChart');
    if (!el) return;
    if (this.progressChart) this.progressChart.destroy();

    const hasData = paid > 0 || remaining > 0;
    this.progressChart = new Chart(el, {
      type: 'doughnut',
      data: {
        labels: hasData ? ['Paid', 'Remaining'] : ['No Loans'],
        datasets: [{
          data: hasData ? [paid, remaining] : [1],
          backgroundColor: hasData ? ['#ec4899', '#383852'] : ['#383852'],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '70%',
        plugins: { legend: { display: false } }
      }
    });
  },

  resizeChart() {
    if (this.progressChart) this.progressChart.resize();
  }
};
