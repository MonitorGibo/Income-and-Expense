const ChartModule = {
  overallBar: null,
  incomePie: null,
  expensePie: null,

  render(totalIncome, totalExpense, incomeByCat, expenseByCat) {
    // Guard against offline mode when Chart.js CDN is not yet cached
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js not loaded yet (offline?). Skipping chart render.');
      return;
    }

    if (this.overallBar) this.overallBar.destroy();
    if (this.incomePie) this.incomePie.destroy();
    if (this.expensePie) this.expensePie.destroy();

    const overallEl = document.getElementById('overallBarChart');
    const incomeEl = document.getElementById('incomePieChart');
    const expenseEl = document.getElementById('expensePieChart');

    if (overallEl) {
      this.overallBar = new Chart(overallEl, {
        type: 'bar',
        data: {
          labels: ['Income', 'Expense'],
          datasets: [{
            data: [totalIncome, totalExpense],
            backgroundColor: ['#10b981', '#ef4444'],
            borderRadius: 8
          }]
        },
        options: {
          responsive: true,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: '#f8fafc' } },
            y: { ticks: { color: '#f8fafc' } }
          }
        }
      });
    }

    if (incomeEl) {
      const incKeys = Object.keys(incomeByCat);
      this.incomePie = new Chart(incomeEl, {
        type: 'pie',
        data: {
          labels: incKeys.length ? incKeys : ['Wala pang Income'],
          datasets: [{
            data: incKeys.length ? Object.values(incomeByCat) : [1],
            backgroundColor: incKeys.length
              ? ['#10b981', '#38bdf8', '#a855f7', '#f59e0b', '#14b8a6', '#6366f1']
              : ['#334155']
          }]
        },
        options: {
          responsive: true,
          plugins: { legend: { labels: { color: '#f8fafc' } } }
        }
      });
    }

    if (expenseEl) {
      const expKeys = Object.keys(expenseByCat);
      this.expensePie = new Chart(expenseEl, {
        type: 'pie',
        data: {
          labels: expKeys.length ? expKeys : ['Wala pang Expense'],
          datasets: [{
            data: expKeys.length ? Object.values(expenseByCat) : [1],
            backgroundColor: expKeys.length
              ? ['#ef4444', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6', '#f97316']
              : ['#334155']
          }]
        },
        options: {
          responsive: true,
          plugins: { legend: { labels: { color: '#f8fafc' } } }
        }
      });
    }
  },

  resizeCharts() {
    if (this.overallBar) this.overallBar.resize();
    if (this.incomePie) this.incomePie.resize();
    if (this.expensePie) this.expensePie.resize();
  }
};
