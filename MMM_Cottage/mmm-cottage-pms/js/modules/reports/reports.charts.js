/**
 * js/modules/reports/reports.charts.js
 * Thin wrapper around Chart.js (window.Chart, loaded from cdnjs in
 * index.html) for the two simple charts this page needs. No advanced
 * analytics — just a bar comparison and a line trend.
 */

let incomeVsExpenseChart = null;
let monthlyRevenueChart = null;

const NAVY = '#2f63b8';
const GREEN = '#16a34a';
const RED = '#dc2626';

export function renderIncomeVsExpenseChart(canvas, data) {
  if (!window.Chart) return;
  if (incomeVsExpenseChart) incomeVsExpenseChart.destroy();

  incomeVsExpenseChart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: data.map((d) => d.label),
      datasets: [{
        data: data.map((d) => d.value),
        backgroundColor: [GREEN, RED],
        borderRadius: 6,
        maxBarThickness: 80
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  });
}

export function renderMonthlyRevenueChart(canvas, data) {
  if (!window.Chart) return;
  if (monthlyRevenueChart) monthlyRevenueChart.destroy();

  monthlyRevenueChart = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels: data.map((d) => d.label),
      datasets: [{
        label: 'Revenue',
        data: data.map((d) => d.revenue),
        borderColor: NAVY,
        backgroundColor: 'rgba(47, 99, 184, 0.12)',
        fill: true,
        tension: 0.25,
        pointRadius: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  });
}

export function destroyCharts() {
  if (incomeVsExpenseChart) { incomeVsExpenseChart.destroy(); incomeVsExpenseChart = null; }
  if (monthlyRevenueChart) { monthlyRevenueChart.destroy(); monthlyRevenueChart = null; }
}
