import dayjs from 'dayjs';

export const inr = (value) => {
  const n = Number(value) || 0;
  const rounded = Math.round((n + Number.EPSILON) * 100) / 100;
  return '₹' + Math.abs(rounded).toLocaleString('en-IN', { maximumFractionDigits: 2 });
};

export const digitsOnly = (value) => String(value || '').replace(/\D/g, '');

export const initials = (name) =>
  String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || '?';

export const fmtDate = (value) => (value ? dayjs(value).format('DD MMM YYYY') : '—');
export const fmtDateTime = (value) => (value ? dayjs(value).format('DD MMM YYYY, hh:mm A') : '—');
export const todayStr = () => dayjs().format('YYYY-MM-DD');
export const nowStr = () => dayjs().format('YYYY-MM-DDTHH:mm');
export const toInputDate = (value) => (value ? dayjs(value).format('YYYY-MM-DD') : '');
export const toInputDateTime = (value) => (value ? dayjs(value).format('YYYY-MM-DDTHH:mm') : '');

export const PAYMENT_STATUS = {
  UNPAID: { label: 'Unpaid', tone: 'danger' },
  PARTIAL: { label: 'Partial', tone: 'warn' },
  PAID: { label: 'Paid', tone: 'success' },
};

export const RECORD_STATUS = {
  OPEN: { label: 'Open', tone: 'info' },
  CLOSED: { label: 'Closed', tone: 'muted' },
};

export const MACHINE_STATUS = {
  AVAILABLE: { label: 'Available', tone: 'success' },
  IN_USE: { label: 'In Use', tone: 'warn' },
  MAINTENANCE: { label: 'Maintenance', tone: 'danger' },
};

export const OWNERSHIP = {
  AGENCY: { label: 'Agency Owned', tone: 'green' },
  RENTED: { label: 'Rented', tone: 'wheat' },
};

export const SETTLEMENT_STATUS = {
  OPEN: { label: 'Open', tone: 'danger' },
  PARTIAL: { label: 'Part Paid', tone: 'warn' },
  SETTLED: { label: 'Settled', tone: 'success' },
};

export const PRICING_TYPES = {
  PER_ACRE: 'Per Acre',
  PER_DAY: 'Per Day',
  FIXED: 'Fixed',
};

export const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK', 'OTHER'];

export const EXPENSE_CATEGORIES = {
  DIESEL: { label: 'Diesel', icon: 'bi-fuel-pump-fill' },
  REPAIRS: { label: 'Repairs', icon: 'bi-tools' },
  MAINTENANCE: { label: 'Maintenance', icon: 'bi-gear-fill' },
  TRANSPORT: { label: 'Transport', icon: 'bi-truck' },
  DRIVER: { label: 'Driver', icon: 'bi-person-badge-fill' },
  OTHER: { label: 'Other', icon: 'bi-three-dots' },
};

export function rateText(pricingType, rate) {
  if (pricingType === 'PER_ACRE') return `${inr(rate)}/acre`;
  if (pricingType === 'PER_DAY') return `${inr(rate)}/day`;
  return `${inr(rate)} fixed`;
}

export function uploadDescription(method) {
  return { CASH: 'Cash', UPI: 'UPI', BANK: 'Bank Transfer', OTHER: 'Other' }[method] || method;
}

export function daysLabel(days) {
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

export function waLink(phone, text) {
  const d = digitsOnly(phone);
  const number = d.length === 10 ? '91' + d : d;
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
