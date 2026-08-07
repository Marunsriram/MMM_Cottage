/**
 * js/utils/format.js — shared display formatters
 */

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

export function formatCurrency(amount) {
  const value = Number(amount);
  if (Number.isNaN(value)) return INR_FORMATTER.format(0);
  return INR_FORMATTER.format(value);
}

export function formatNumber(value) {
  const n = Number(value);
  return Number.isNaN(n) ? '0' : n.toLocaleString('en-IN');
}

export function formatPhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  return digits;
}

export function initials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function titleCase(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function truncate(str, max = 60) {
  if (!str) return '';
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

export function statusBadgeClass(status) {
  const map = {
    Available: 'badge--available',
    Reserved: 'badge--reserved',
    Occupied: 'badge--occupied',
    Cleaning: 'badge--cleaning',
    Maintenance: 'badge--maintenance',
    CheckedIn: 'badge--occupied',
    CheckedOut: 'badge--cleaning',
    Completed: 'badge--available',
    Cancelled: 'badge--maintenance'
  };
  return map[status] || 'badge--reserved';
}
