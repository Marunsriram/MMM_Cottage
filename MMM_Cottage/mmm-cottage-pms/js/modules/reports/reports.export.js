/**
 * js/modules/reports/reports.export.js
 *
 * Export Report to Excel (SheetJS) / Export Report to PDF (jsPDF).
 * Both export the summary numbers + the two charts' underlying data as
 * clean tables — not a raw transaction dump (that's what Settings'
 * full Backup export is for) and not a rendered image of the charts
 * themselves, per "keep it simple, no advanced analytics".
 */

import { formatCurrency } from '../../utils/format.js';

export function exportReportExcel(report, settings = {}) {
  const XLSX = window.XLSX;
  if (!XLSX) {
    throw new Error('Excel export library did not load. Check your internet connection and try again.');
  }

  const summaryRows = [
    { Metric: "Today's Income", Value: report.today.income },
    { Metric: "Today's Expenses", Value: report.today.expenses },
    { Metric: "Today's Profit", Value: report.today.profit },
    { Metric: 'Current Month Income', Value: report.currentMonth.income },
    { Metric: 'Current Month Expenses', Value: report.currentMonth.expenses },
    { Metric: 'Current Month Profit', Value: report.currentMonth.profit },
    { Metric: `Range Income (${report.range.dateFrom} to ${report.range.dateTo})`, Value: report.range.income },
    { Metric: 'Range Expenses', Value: report.range.expenses },
    { Metric: 'Range Profit', Value: report.range.profit },
    { Metric: 'Total Bookings (range)', Value: report.range.totalBookings },
    { Metric: 'Completed Bookings (range)', Value: report.range.completedBookings },
    { Metric: 'Cancelled Bookings (range)', Value: report.range.cancelledBookings },
    { Metric: 'Occupancy % (range)', Value: report.range.occupancyPercent },
    { Metric: 'Pending Balance (range)', Value: report.range.pendingBalance }
  ];

  const monthlyRows = report.charts.monthlyRevenue.map((m) => ({ Month: m.label, Revenue: m.revenue }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(monthlyRows), 'Monthly Revenue');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${(settings.businessName || 'mmm-cottage').replace(/\s+/g, '-').toLowerCase()}-report-${stamp}.xlsx`);
}

export function exportReportPdf(report, settings = {}) {
  const jspdfLib = window.jspdf;
  if (!jspdfLib || !jspdfLib.jsPDF) {
    throw new Error('PDF library did not load. Check your internet connection and try again.');
  }

  const { jsPDF } = jspdfLib;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 48;

  doc.setFontSize(16);
  doc.text(settings.businessName || 'MMM Cottage', 40, y);
  y += 20;
  doc.setFontSize(11);
  doc.setTextColor(80);
  doc.text(`Report: ${report.range.dateFrom} to ${report.range.dateTo}`, 40, y);
  doc.setTextColor(0);
  y += 28;

  const section = (title, rows) => {
    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.text(title, 40, y);
    doc.setFont(undefined, 'normal');
    y += 18;
    doc.setFontSize(10);
    rows.forEach(([label, value]) => {
      doc.setTextColor(100);
      doc.text(label, 48, y);
      doc.setTextColor(0);
      doc.text(String(value), 260, y);
      y += 15;
    });
    y += 14;
  };

  section("Today", [
    ["Today's Income", formatCurrency(report.today.income)],
    ["Today's Expenses", formatCurrency(report.today.expenses)],
    ["Today's Profit", formatCurrency(report.today.profit)]
  ]);

  section('Current Month', [
    ['Income', formatCurrency(report.currentMonth.income)],
    ['Expenses', formatCurrency(report.currentMonth.expenses)],
    ['Profit', formatCurrency(report.currentMonth.profit)]
  ]);

  section(`Selected Range (${report.range.dateFrom} to ${report.range.dateTo})`, [
    ['Income', formatCurrency(report.range.income)],
    ['Expenses', formatCurrency(report.range.expenses)],
    ['Profit', formatCurrency(report.range.profit)],
    ['Total Bookings', report.range.totalBookings],
    ['Completed Bookings', report.range.completedBookings],
    ['Cancelled Bookings', report.range.cancelledBookings],
    ['Occupancy %', report.range.occupancyPercent + '%'],
    ['Pending Balance', formatCurrency(report.range.pendingBalance)]
  ]);

  section('Monthly Revenue (last 6 months)', report.charts.monthlyRevenue.map((m) => [m.label, formatCurrency(m.revenue)]));

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`${(settings.businessName || 'mmm-cottage').replace(/\s+/g, '-').toLowerCase()}-report-${stamp}.pdf`);
}
