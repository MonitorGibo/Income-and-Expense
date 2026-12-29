const ChartModule = {
  overallBar: null,
  incomePie: null,
  expensePie: null,

  render(totalIncome, totalExpense, incomeByCat, expenseByCat) {
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js not loaded yet (offline?). Skipping chart render.');
      return;
    }

    if (this.overallBar) this.overallBar.destroy();
    if (this.incomePie) this.incomePie.destroy();
    if (this.expensePie) this.expensePie.destroy();

    const overallEl = document.getElementById('overallBarChart');
    if (overallEl) {
      const ctx = overallEl.getContext('2d');
      const incGrad = ctx.createLinearGradient(0, 0, 0, 170);
      incGrad.addColorStop(0, '#22d3ee');
      incGrad.addColorStop(1, '#8b5cf6');
      const expGrad = ctx.createLinearGradient(0, 0, 0, 170);
      expGrad.addColorStop(0, '#ec4899');
      expGrad.addColorStop(1, '#6366f1');

      this.overallBar = new Chart(overallEl, {
        type: 'bar',
        data: {
          labels: ['Income', 'Expense'],
          datasets: [{
            data: [totalIncome, totalExpense],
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
            x: {
              grid: { display: false },
              ticks: { color: '#cbd5e1', font: { weight: '600' } }
            },
            y: {
              grid: { color: 'rgba(255,255,255,0.06)' },
              ticks: { color: '#9b9bb5', font: { size: 11 } }
            }
          }
        }
      });
    }

    const incomeEl = document.getElementById('incomePieChart');
    if (incomeEl) {
      const incKeys = Object.keys(incomeByCat);
      this.incomePie = new Chart(incomeEl, {
        type: 'doughnut',
        data: {
          labels: incKeys.length ? incKeys : ['No Income Yet'],
          datasets: [{
            data: incKeys.length ? Object.values(incomeByCat) : [1],
            backgroundColor: incKeys.length
              ? ['#8b5cf6', '#22d3ee', '#10b981', '#ec4899', '#f59e0b', '#6366f1']
              : ['#383852'],
            borderWidth: 0,
            hoverOffset: 4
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

    const expenseEl = document.getElementById('expensePieChart');
    if (expenseEl) {
      const expKeys = Object.keys(expenseByCat);
      this.expensePie = new Chart(expenseEl, {
        type: 'doughnut',
        data: {
          labels: expKeys.length ? expKeys : ['No Expense Yet'],
          datasets: [{
            data: expKeys.length ? Object.values(expenseByCat) : [1],
            backgroundColor: expKeys.length
              ? ['#ec4899', '#8b5cf6', '#3b82f6', '#f59e0b', '#f43f5e', '#22d3ee']
              : ['#383852'],
            borderWidth: 0,
            hoverOffset: 4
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
    if (this.overallBar) this.overallBar.resize();
    if (this.incomePie) this.incomePie.resize();
    if (this.expensePie) this.expensePie.resize();
  }
};
