const FarmModule = {
  filterCrop: 'all',
  filterType: 'all',
  searchQuery: '',
  trendChart: null,
  costChart: null,

  init() {
    const dateInput = document.getElementById('farm-date');
    if (dateInput) dateInput.value = UIModule.getLocalDateString();

    // Farm bottom nav tabs
    document.querySelectorAll('[data-farm-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-farm-tab]').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.farm-tab').forEach(t => t.classList.remove('active'));
        if (!btn.classList.contains('nav-fab')) btn.classList.add('active');
        document.getElementById(btn.dataset.farmTab).classList.add('active');
        setTimeout(() => this.resizeCharts(), 40);
      });
    });

    // Mode Toggle (Expense vs Harvest Income)
    const btnExp = document.getElementById('btn-farm-mode-expense');
    const btnInc = document.getElementById('btn-farm-mode-income');
    const typeInput = document.getElementById('farm-type');
    const lblCat = document.getElementById('lbl-farm-cat');
    const catInput = document.getElementById('farm-category');
    const btnSave = document.getElementById('btn-farm-save');

    btnExp.addEventListener('click', () => {
      typeInput.value = 'expense';
      btnExp.classList.add('active');
      btnInc.classList.remove('active');
      lblCat.textContent = 'Category (Expense Type)';
      catInput.placeholder = 'e.g. Fertilizer, Seeds, Labor, Pesticide';
      btnSave.textContent = 'Save Crop Expense';
    });

    btnInc.addEventListener('click', () => {
      typeInput.value = 'income';
      btnInc.classList.add('active');
      btnExp.classList.remove('active');
      lblCat.textContent = 'Category (Harvest Source)';
      catInput.placeholder = 'e.g. Harvest Sale, Buyer Wholesale';
      btnSave.textContent = 'Save Harvest Income';
    });

    // Crop filter dropdown
    document.getElementById('farm-crop-filter').addEventListener('change', e => {
      this.filterCrop = e.target.value;
      this.render();
    });

    // Search & filter history
    document.getElementById('farm-search').addEventListener('input', e => {
      this.searchQuery = e.target.value;
      this.renderHistory(this.getRecords());
    });

    document.querySelectorAll('.farm-filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.farm-filter-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        this.filterType = pill.dataset.farmFilter;
        this.renderHistory(this.getRecords());
      });
    });

    const farmCancelBtn = document.getElementById('farm-cancel-edit');
    if (farmCancelBtn) farmCancelBtn.addEventListener('click', () => this.resetForm());

    // Submit form (Add or Edit)
    document.getElementById('farm-form').addEventListener('submit', e => {
      e.preventDefault();
      const editId = document.getElementById('farm-edit-id').value;
      const record = {
        id: editId || ('farm_' + Date.now()),
        type: typeInput.value,
        crop: document.getElementById('farm-crop').value.trim(),
        category: catInput.value.trim(),
        amount: parseFloat(document.getElementById('farm-amount').value) || 0,
        date: dateInput.value || UIModule.getLocalDateString(),
        description: document.getElementById('farm-desc').value.trim()
      };
      if (editId) {
        const list = this.getRecords();
        const idx = list.findIndex(r => String(r.id) === String(editId));
        if (idx !== -1) list[idx] = record;
        else list.unshift(record);
        StorageModule.saveList(Config.FARM_KEY, list);
      } else {
        StorageModule.addToList(Config.FARM_KEY, record);
      }
      StorageModule.queueOp(Config.FARM_TABLE, 'upsert', record);
      SyncModule.syncPending();
      this.resetForm();
      this.render();
      if (typeof OverviewModule !== 'undefined') OverviewModule.render();
      this.goTab('farm-tab-overview');
    });

    this.render();
  },

  goTab(tabId) {
    document.querySelectorAll('[data-farm-tab]').forEach(b => {
      b.classList.toggle('active', b.dataset.farmTab === tabId && !b.classList.contains('nav-fab'));
    });
    document.querySelectorAll('.farm-tab').forEach(t => {
      t.classList.toggle('active', t.id === tabId);
    });
    setTimeout(() => this.resizeCharts(), 40);
  },

  getRecords() {
    return StorageModule.getList(Config.FARM_KEY);
  },

  editRecord(id) {
    const r = this.getRecords().find(item => String(item.id) === String(id));
    if (!r) return;
    document.getElementById('farm-edit-id').value = r.id;
    document.getElementById('farm-type').value = r.type;
    document.getElementById('farm-date').value = r.date || UIModule.getLocalDateString();
    document.getElementById('farm-crop').value = r.crop || '';
    document.getElementById('farm-category').value = r.category || '';
    document.getElementById('farm-amount').value = r.amount || '';
    document.getElementById('farm-desc').value = r.description || '';
    document.getElementById('farm-form-label').textContent = 'Edit Farm Record';
    document.getElementById('farm-cancel-edit').hidden = false;
    document.getElementById('btn-farm-save').textContent = r.type === 'income' ? 'Update Harvest Income' : 'Update Crop Expense';
    if (r.type === 'income') {
      document.getElementById('btn-farm-mode-income').classList.add('active');
      document.getElementById('btn-farm-mode-expense').classList.remove('active');
    } else {
      document.getElementById('btn-farm-mode-expense').classList.add('active');
      document.getElementById('btn-farm-mode-income').classList.remove('active');
    }
    this.goTab('farm-tab-add');
  },

  resetForm() {
    document.getElementById('farm-form').reset();
    document.getElementById('farm-edit-id').value = '';
    document.getElementById('farm-date').value = UIModule.getLocalDateString();
    document.getElementById('farm-form-label').textContent = 'New Farm Record';
    document.getElementById('farm-cancel-edit').hidden = true;
    const isInc = document.getElementById('farm-type').value === 'income';
    document.getElementById('btn-farm-save').textContent = isInc ? 'Save Harvest Income' : 'Save Crop Expense';
  },

  deleteRecord(id) {
    if (!confirm('Delete this farm record?')) return;
    StorageModule.deleteFromList(Config.FARM_KEY, id);
    StorageModule.queueOp(Config.FARM_TABLE, 'delete', { id });
    SyncModule.syncPending();
    this.render();
    if (typeof OverviewModule !== 'undefined') OverviewModule.render();
  },

  render() {
    const all = this.getRecords();
    const cropMap = {};
    const cropNames = [];

    all.forEach(r => {
      const raw = (r.crop || 'General').trim();
      const key = raw.toLowerCase();
      if (!cropMap[key]) {
        cropMap[key] = { name: raw, income: 0, expense: 0 };
        cropNames.push(raw);
      }
      if (r.type === 'income') cropMap[key].income += Number(r.amount) || 0;
      else cropMap[key].expense += Number(r.amount) || 0;
    });

    // Update datalist & filter dropdown
    const datalist = document.getElementById('farm-crop-datalist');
    if (datalist) {
      datalist.innerHTML = cropNames.map(c => `<option value="${UIModule.escapeHtml(c)}"></option>`).join('');
    }

    const filterSel = document.getElementById('farm-crop-filter');
    if (filterSel) {
      const prev = this.filterCrop;
      filterSel.innerHTML = `<option value="all">All Crops</option>` +
        cropNames.map(c => `<option value="${UIModule.escapeHtml(c.toLowerCase())}">${UIModule.escapeHtml(c)}</option>`).join('');
      filterSel.value = cropMap[prev] ? prev : 'all';
      this.filterCrop = filterSel.value;
    }

    const scoped = this.filterCrop === 'all'
      ? all
      : all.filter(r => (r.crop || 'General').trim().toLowerCase() === this.filterCrop);

    let totalIncome = 0;
    let totalExpense = 0;
    const expByCat = {};
    const expLabels = {};

    scoped.forEach(r => {
      const amt = Number(r.amount) || 0;
      if (r.type === 'income') {
        totalIncome += amt;
      } else {
        totalExpense += amt;
        const rawCat = (r.category || 'Other').trim();
        const ck = rawCat.toLowerCase();
        if (!expLabels[ck]) expLabels[ck] = rawCat;
        const label = expLabels[ck];
        expByCat[label] = (expByCat[label] || 0) + amt;
      }
    });

    const netProfit = totalIncome - totalExpense;
    document.getElementById('farm-net-profit').textContent = UIModule.formatMoney(netProfit);
    document.getElementById('farm-total-income').textContent = UIModule.formatMoney(totalIncome);
    document.getElementById('farm-total-expense').textContent = UIModule.formatMoney(totalExpense);
    document.getElementById('farm-cost-center').textContent = UIModule.formatMoney(totalExpense);

    const badge = document.getElementById('farm-crop-badge');
    if (badge) {
      badge.textContent = this.filterCrop === 'all' ? 'All Crops' : (cropMap[this.filterCrop]?.name || 'Crop');
    }

    const roiEl = document.getElementById('farm-roi-note');
    if (roiEl) {
      if (totalExpense > 0 && totalIncome > 0) {
        const roi = Math.round(((totalIncome - totalExpense) / totalExpense) * 100);
        roiEl.textContent = roi >= 0 ? `ROI: +${roi}% return on crop cost` : `Loss: ${roi}% vs crop cost`;
      } else if (totalExpense > 0) {
        roiEl.textContent = `Invested ${UIModule.formatMoney(totalExpense)} so far — awaiting harvest`;
      } else {
        roiEl.textContent = 'Add crop expenses & harvest sales';
      }
    }

    // Horizontal Active Crops cards
    const cropEntries = Object.values(cropMap);
    document.getElementById('farm-crop-cards').innerHTML = cropEntries.length
      ? cropEntries.map((c, idx) => {
          const prof = c.income - c.expense;
          return `
            <div class="mini-card ${prof < 0 ? 'negative' : 'positive'}">
              <div class="mini-card-icon c${idx % 5}">${UIModule.escapeHtml(c.name.charAt(0).toUpperCase())}</div>
              <strong>${UIModule.formatMoney(prof)}</strong>
              <small>${UIModule.escapeHtml(c.name)} • Cost ${UIModule.formatMoney(c.expense)}</small>
            </div>
          `;
        }).join('')
      : `<div class="mini-card"><small>No crops yet. Tap + to add expenses or harvest sales.</small></div>`;

    // Expense Rank
    const rankEl = document.getElementById('farm-expense-rank');
    const sorted = Object.entries(expByCat).sort((a, b) => b[1] - a[1]);
    rankEl.innerHTML = sorted.length
      ? sorted.map(([cat, amt]) => {
          const pct = totalExpense > 0 ? Math.round((amt / totalExpense) * 100) : 0;
          return `
            <li class="rank-item">
              <div class="rank-top">
                <span><strong>${UIModule.escapeHtml(cat)}</strong> (${pct}%)</span>
                <span>${UIModule.formatMoney(amt)}</span>
              </div>
              <div class="bar-bg"><div class="bar-fill expense" style="width:${pct}%"></div></div>
            </li>
          `;
        }).join('')
      : `<li class="rank-item"><small class="muted-sm">No crop expenses yet.</small></li>`;

    this.renderHistory(all);
    this.renderCharts(totalIncome, totalExpense, expByCat);
  },

  renderHistory(all) {
    const q = this.searchQuery.toLowerCase();
    const filtered = all.filter(r => {
      const matchType = this.filterType === 'all' || r.type === this.filterType;
      const text = `${r.crop || ''} ${r.category || ''} ${r.description || ''} ${r.date || ''}`.toLowerCase();
      return matchType && text.includes(q);
    });

    const el = document.getElementById('farm-tx-list');
    el.innerHTML = filtered.length
      ? filtered.slice(0, 50).map(r => `
          <li class="tx-item">
            <div>
              <strong>${UIModule.escapeHtml(r.category)} <span class="muted-sm">• ${UIModule.escapeHtml(r.crop)}</span></strong>
              <small>${UIModule.escapeHtml(r.date)}${r.description ? ' • ' + UIModule.escapeHtml(r.description) : ''}</small>
            </div>
            <div class="tx-right">
              <span class="tx-amt ${r.type === 'income' ? 'income' : 'expense'}">${r.type === 'income' ? '+' : '-'}${UIModule.formatMoney(r.amount)}</span>
              <div class="tx-actions">
                <button type="button" class="btn-mini edit" data-edit-farm="${UIModule.escapeHtml(r.id)}">Edit</button>
                <button type="button" class="btn-mini del" data-del-farm="${UIModule.escapeHtml(r.id)}">Del</button>
              </div>
            </div>
          </li>
        `).join('')
      : `<li class="tx-item"><small class="muted-sm">No farm records found.</small></li>`;

    document.querySelectorAll('[data-edit-farm]').forEach(btn => {
      btn.addEventListener('click', () => this.editRecord(btn.dataset.editFarm));
    });

    document.querySelectorAll('[data-del-farm]').forEach(btn => {
      btn.addEventListener('click', () => this.deleteRecord(btn.dataset.delFarm));
    });
  },

  renderCharts(income, expense, expByCat) {
    if (typeof Chart === 'undefined') return;

    const trendEl = document.getElementById('farmTrendChart');
    if (trendEl) {
      if (this.trendChart) this.trendChart.destroy();
      const ctx = trendEl.getContext('2d');
      const incGrad = ctx.createLinearGradient(0, 0, 0, 170);
      incGrad.addColorStop(0, '#10b981');
      incGrad.addColorStop(1, '#06b6d4');
      const expGrad = ctx.createLinearGradient(0, 0, 0, 170);
      expGrad.addColorStop(0, '#ec4899');
      expGrad.addColorStop(1, '#8b5cf6');

      this.trendChart = new Chart(trendEl, {
        type: 'bar',
        data: {
          labels: ['Harvest Income', 'Crop Expenses'],
          datasets: [{
            data: [income, expense],
            backgroundColor: [incGrad, expGrad],
            borderRadius: 12,
            barThickness: 42
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false }, ticks: { color: '#cbd5e1', font: { weight: '600' } } },
            y: { grid: { color: 'rgba(255,255,255,0.06)' }, ticks: { color: '#9b9bb5' } }
          }
        }
      });
    }

    const costEl = document.getElementById('farmCostPieChart');
    if (costEl) {
      if (this.costChart) this.costChart.destroy();
      const keys = Object.keys(expByCat);
      this.costChart = new Chart(costEl, {
        type: 'doughnut',
        data: {
          labels: keys.length ? keys : ['No Costs Yet'],
          datasets: [{
            data: keys.length ? Object.values(expByCat) : [1],
            backgroundColor: keys.length
              ? ['#06b6d4', '#8b5cf6', '#10b981', '#ec4899', '#f59e0b', '#3b82f6']
              : ['#383852'],
            borderWidth: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '66%',
          plugins: { legend: { display: false } }
        }
      });
    }
  },

  resizeCharts() {
    if (this.trendChart) this.trendChart.resize();
    if (this.costChart) this.costChart.resize();
  }
};
