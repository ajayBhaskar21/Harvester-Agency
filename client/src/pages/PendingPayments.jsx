import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, Pill, SuccessAlert } from '../components/Common.jsx';
import { PAYMENT_METHODS, digitsOnly, fmtDateTime, inr, nowStr, uploadDescription } from '../utils.js';

const uuid = () => {
  try {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  } catch {
    // ignore
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

function DaysBadge({ days }) {
  const tone = days > 30 ? 'danger' : days > 14 ? 'warn' : 'info';
  return (
    <Pill tone={tone}>
      <i className="bi bi-clock-history" />
      {days === 0 ? 'Today' : days === 1 ? '1 day' : `${days} days`}
    </Pill>
  );
}

export default function PendingPayments() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [waBusyId, setWaBusyId] = useState(null);
  const [search, setSearch] = useState('');

  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', paidAt: nowStr(), referenceNote: '' });
  const [payKey, setPayKey] = useState('');
  const [payError, setPayError] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await api.get('/harvest-records/pending-payments'));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const stats = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          pending: acc.pending + r.farmerPendingAmount,
          oldest: Math.max(acc.oldest, r.daysSinceHarvest),
        }),
        { pending: 0, oldest: 0 }
      ),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = digitsOnly(search);
    if (!q) return rows;
    return rows.filter(
      (r) =>
        String(r.farmer?.name || '').toLowerCase().includes(q) ||
        (digits.length > 0 && digitsOnly(r.farmer?.phone || '').includes(digits))
    );
  }, [rows, search]);

  const openPay = (r) => {
    setPayTarget(r);
    setPayForm({ amount: String(r.farmerPendingAmount), method: 'CASH', paidAt: nowStr(), referenceNote: '' });
    setPayKey(uuid());
    setPayError('');
  };

  const submitPayment = async (e) => {
    e.preventDefault();
    setPayError('');
    const amount = Number(payForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) return setPayError('Enter an amount greater than 0.');
    if (amount > payTarget.farmerPendingAmount + 0.005) {
      return setPayError(`Amount cannot be more than the pending balance (${inr(payTarget.farmerPendingAmount)}).`);
    }
    setPayBusy(true);
    try {
      await api.post(`/harvest-records/${payTarget._id}/payments`, {
        amount,
        method: payForm.method,
        paidAt: payForm.paidAt || nowStr(),
        referenceNote: payForm.referenceNote,
        idempotencyKey: payKey,
      });
      setSuccess(`Payment of ${inr(amount)} recorded for #${payTarget.recordCode}.`);
      setPayTarget(null);
      await load();
    } catch (err) {
      setPayError(err.message);
    } finally {
      setPayBusy(false);
    }
  };

  const sendReminder = async (r) => {
    setError(null);
    setWaBusyId(r._id);
    let win = null;
    try {
      win = window.open('about:blank', '_blank');
    } catch {
      win = null;
    }
    try {
      const res = await api.post(`/harvest-records/${r._id}/whatsapp`);
      if (win && !win.closed) win.location.href = res.whatsappUrl;
      else window.open(res.whatsappUrl, '_blank', 'noopener');
      setSuccess(`WhatsApp reminder for #${r.recordCode} opened. Press Send inside WhatsApp.`);
      load();
    } catch (err) {
      if (win && !win.closed) win.close();
      setError(err);
    } finally {
      setWaBusyId(null);
    }
  };

  return (
    <>
      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      <ErrorAlert error={error} onRetry={load} />

      <div className="hero-card mb-3">
        <div className="label">Total pending from farmers</div>
        <div className="amount">{inr(stats.pending)}</div>
        <div className="sub">
          {rows.length} open bill{rows.length === 1 ? '' : 's'}
          {stats.oldest > 0 ? ` · oldest ${stats.oldest} days` : ''}
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <Loading label="Loading pending payments…" />
      ) : rows.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-emoji-smile" title="No pending payments">
            Every open harvest record is fully collected.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="search-row">
            <div className="input-group">
              <span className="input-group-text">
                <i className="bi bi-search" />
              </span>
              <input
                className="form-control"
                placeholder="Search by name or phone"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search pending payments"
              />
              {search && (
                <button type="button" className="btn btn-outline-farm btn-sm" onClick={() => setSearch('')} aria-label="Clear search">
                  <i className="bi bi-x-lg" />
                </button>
              )}
            </div>
          </div>
          <div className="small muted mb-2">
            {filtered.length} of {rows.length} bill{rows.length === 1 ? '' : 's'} shown
          </div>
          {filtered.length === 0 ? (
            <div className="farm-card">
              <EmptyState icon="bi-search" title="No matching pending payments">
                Try another name or phone number.
              </EmptyState>
            </div>
          ) : (
        <div className="list-stack" style={{ opacity: loading ? 0.6 : 1 }}>
          {filtered.map((r) => (
            <div className="farm-card" key={r._id}>
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-start gap-2">
                  <div className="min-w-0">
                    <div className="list-title">{r.farmer?.name || 'Farmer'}</div>
                    <div className="list-sub">
                      #{r.recordCode} · {fmtDateTime(r.harvestDate)}
                    </div>
                    <div className="list-sub">
                      {r.farmer?.phone || 'No phone'} · {r.machine?.name}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="list-amount money-danger">{inr(r.farmerPendingAmount)}</div>
                    <div className="small muted">of {inr(r.totalFarmerAmount)}</div>
                  </div>
                </div>

                <div className="d-flex align-items-center justify-content-between gap-2 mt-2">
                  <DaysBadge days={r.daysSinceHarvest} />
                  <span className="small muted">Paid {inr(r.farmerPaidAmount)}</span>
                </div>

                <div className="d-flex gap-2 mt-3">
                  <button type="button" className="btn btn-farm btn-sm flex-fill" onClick={() => openPay(r)}>
                    <i className="bi bi-cash-coin" /> Record Payment
                  </button>
                  <button type="button" className="btn btn-wa btn-sm flex-fill" onClick={() => sendReminder(r)} disabled={waBusyId === r._id}>
                    {waBusyId === r._id ? <span className="spinner-border spinner-border-sm" /> : <i className="bi bi-whatsapp" />} Remind
                  </button>
                  <Link to={`/harvest-records/${r._id}`} className="btn btn-outline-farm btn-sm icon-action" aria-label="View record">
                    <i className="bi bi-chevron-right" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
          )}
        </>
      )}

      <Modal
        open={Boolean(payTarget)}
        title={payTarget ? `Record Payment — #${payTarget.recordCode}` : ''}
        onClose={() => !payBusy && setPayTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setPayTarget(null)} disabled={payBusy}>
              Cancel
            </button>
            <button type="submit" form="pending-payment-form" className="btn btn-farm" disabled={payBusy}>
              {payBusy ? 'Saving…' : 'Save Payment'}
            </button>
          </>
        }
      >
        {payError && <ErrorAlert error={{ message: payError }} />}
        {payTarget && (
          <>
            <div className="calc-box mb-3">
              <div className="calc-row">
                <span className="muted">
                  {payTarget.farmer?.name || 'Farmer'} · {fmtDateTime(payTarget.harvestDate)}
                </span>
                <span className="small muted">{payTarget.daysSinceHarvest} days ago</span>
              </div>
              <div className="calc-row">
                <span className="muted">Total bill</span>
                <strong>{inr(payTarget.totalFarmerAmount)}</strong>
              </div>
              <div className="calc-row">
                <span className="muted">Already paid</span>
                <strong>{inr(payTarget.farmerPaidAmount)}</strong>
              </div>
              <div className="calc-row total">
                <span>Pending now</span>
                <span className="text-danger">{inr(payTarget.farmerPendingAmount)}</span>
              </div>
            </div>
            <form id="pending-payment-form" onSubmit={submitPayment} noValidate>
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center">
                  <label className="form-label mb-0">Payment Amount (₹) *</label>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-farm py-0"
                    onClick={() => setPayForm((f) => ({ ...f, amount: String(payTarget.farmerPendingAmount) }))}
                  >
                    Full pending
                  </button>
                </div>
                <div className="input-group mt-1">
                  <span className="input-group-text">₹</span>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    max={payTarget.farmerPendingAmount}
                    inputMode="decimal"
                    className="form-control"
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    autoFocus
                  />
                </div>
              </div>
              <div className="row g-2 mb-3">
                <div className="col-6">
                  <label className="form-label">Method</label>
                  <select className="form-select" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {uploadDescription(m)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6">
                  <label className="form-label">Paid On (Date &amp; Time)</label>
                  <input type="datetime-local" className="form-control" max={nowStr()} value={payForm.paidAt} onChange={(e) => setPayForm({ ...payForm, paidAt: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="form-label">Reference / Note</label>
                <input
                  className="form-control"
                  placeholder="e.g., UPI ref or cash note"
                  value={payForm.referenceNote}
                  onChange={(e) => setPayForm({ ...payForm, referenceNote: e.target.value })}
                />
              </div>
            </form>
          </>
        )}
      </Modal>
    </>
  );
}
