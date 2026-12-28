

const ChartModule = {
  pieChart: null,
  barChart: null,
  render(transactions) {
    const expensesByCat = {};
    let totalIncome = 0, totalExpense = 0;

    transactions.forEach(tx => {
      const amt = Number(tx.amount);
      if (tx.type === 'income') totalIncome += amt;
      else {
        totalExpense += amt;
        expensesByCat[tx.category] = (expensesByCat[tx.category] || 0) + amt;
      }
    });

    if (this.pieChart) this.pieChart.destroy();
    if (this.barChart) this.barChart.destroy();

    this.pieChart = new Chart(document.getElementById('pieChart'), {
      type: 'pie',
      data: {
        labels: Object.keys(expensesByCat),
        datasets: [{ data: Object.values(expensesByCat), backgroundColor: ['#ef4444','#f59e0b','#3b82f6','#10b981','#a855f7'] }]
      },
      options: { plugins: { legend: { labels: { color: '#f8fafc' } } } }
    });

    this.barChart = new Chart(document.getElementById('barChart'), {
      type: 'bar',
      data: {
        labels: ['Income', 'Expense'],
        datasets: [{ label: 'PHP', data: [totalIncome, totalExpense], backgroundColor: ['#10b981', '#ef4444'] }]
      },
      options: { plugins: { legend: { display: false } }, scales: { x: { ticks: { color: '#f8fafc' } }, y: { ticks: { color: '#f8fafc' } } } }
    });
  }
};
