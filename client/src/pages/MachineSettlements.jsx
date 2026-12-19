import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, StatusPill, SuccessAlert } from '../components/Common.jsx';
import { PAYMENT_METHODS, SETTLEMENT_STATUS, inr, nowStr, uploadDescription } from '../utils.js';

export default function MachineSettlements() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', paidAt: nowStr(), note: '' });
  const [payError, setPayError] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await api.get('/machine-settlements'));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => (statusFilter ? rows.filter((s) => s.status === statusFilter) : rows), [rows, statusFilter]);

  const stats = useMemo(
    () =>
      rows.reduce(
        (acc, s) => ({
          net: acc.net + s.netPayable,
          paid: acc.paid + s.paidAmount,
          pending: acc.pending + Math.max(0, s.pendingAmount),
        }),
        { net: 0, paid: 0, pending: 0 }
      ),
    [rows]
  );

  const openPay = (s) => {
    setPayTarget(s);
    setPayForm({ amount: String(Math.max(0, s.pendingAmount)), method: 'CASH', paidAt: nowStr(), note: '' });
    setPayError('');
  };

  const submitPayout = async (e) => {
    e.preventDefault();
    setPayError('');
    const amount = Number(payForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) return setPayError('Enter a payout amount greater than 0.');
    if (amount > payTarget.pendingAmount + 0.005) {
      return setPayError(`Payout cannot be more than the pending amount (${inr(payTarget.pendingAmount)}).`);
    }
    setPayBusy(true);
    try {
      await api.post(`/machine-settlements/${payTarget._id}/payments`, {
        amount,
        method: payForm.method,
        paidAt: payForm.paidAt || nowStr(),
        note: payForm.note,
      });
      setSuccess(`Payout of ${inr(amount)} recorded for ${payTarget.machine?.name}.`);
      setPayTarget(null);
      await load();
    } catch (err) {
      setPayError(err.message);
    } finally {
      setPayBusy(false);
    }
  };

  return (
    <>
      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      <ErrorAlert error={error} onRetry={load} />

      <div className="hero-card mb-3">
        <div className="label">Pending to machine owners</div>
        <div className="amount">{inr(stats.pending)}</div>
        <div className="sub">
          Net payable {inr(stats.net)} · Paid {inr(stats.paid)}
        </div>
      </div>

      <div className="page-head">
        <div className="segmented">
          {[
            ['', 'All'],
            ['OPEN', 'Open'],
            ['PARTIAL', 'Part Paid'],
            ['SETTLED', 'Settled'],
          ].map(([val, label]) => (
            <button key={val} type="button" className={statusFilter === val ? 'active' : ''} onClick={() => setStatusFilter(val)}>
              {label}
            </button>
          ))}
        </div>
        <Link to="/expenses" className="btn btn-outline-farm btn-sm">
          <i className="bi bi-receipt-cutoff" /> Expenses
        </Link>
      </div>

      {loading && rows.length === 0 ? (
        <Loading label="Loading settlements…" />
      ) : visible.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-wallet2" title="No settlements">
            Settlements appear when a harvest record uses a rented machine.
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack" style={{ opacity: loading ? 0.6 : 1 }}>
          {visible.map((s) => (
            <div className="farm-card" key={s._id}>
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-start gap-2">
                  <div className="min-w-0">
                    <div className="list-title">{s.machine?.name || 'Machine'}</div>
                    <div className="list-sub">
                      {s.ownerName || s.machine?.ownerName || 'Owner'}
                      {s.machine?.ownerPhone ? ` · ${s.machine.ownerPhone}` : ''}
                    </div>
                  </div>
                  <StatusPill map={SETTLEMENT_STATUS} value={s.status} />
                </div>

                <div className="mt-2">
                  <div className="detail-row">
                    <span className="muted">Gross machine amount</span>
                    <span className="money">{inr(s.grossMachineAmount)}</span>
                  </div>
                  <div className="detail-row">
                    <span className="muted">Less: expenses</span>
                    <span className="money money-danger">− {inr(s.totalExpensesDeducted)}</span>
                  </div>
                  <div className="detail-row">
                    <span className="fw-semibold">Net payable</span>
                    <span className="money">{inr(s.netPayable)}</span>
                  </div>
                  <div className="detail-row">
                    <span className="muted">Paid</span>
                    <span className="money money-success">{inr(s.paidAmount)}</span>
                  </div>
                  <div className="detail-row" style={{ borderBottom: 'none' }}>
                    <span className="fw-bold">Pending</span>
                    <span className={`money ${s.pendingAmount > 0 ? 'money-danger' : 'money-success'}`}>{inr(s.pendingAmount)}</span>
                  </div>
                </div>

                <div className="d-flex gap-2 mt-2">
                  <Link to={`/machine-settlements/${s._id}`} className="btn btn-outline-farm btn-sm flex-fill">
                    <i className="bi bi-list-ul" /> Details
                  </Link>
                  {s.pendingAmount > 0.005 && (
                    <button type="button" className="btn btn-farm btn-sm flex-fill" onClick={() => openPay(s)}>
                      <i className="bi bi-cash-coin" /> Pay Owner
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="small muted mt-3">
        <i className="bi bi-info-circle me-1" /> Net Payable = Gross Machine Amount − Expenses. Pending = Net Payable − Paid.
      </div>

      <Modal
        open={Boolean(payTarget)}
        title={payTarget ? `Record Payout — ${payTarget.machine?.name || ''}` : ''}
        onClose={() => !payBusy && setPayTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setPayTarget(null)} disabled={payBusy}>
              Cancel
            </button>
            <button type="submit" form="payout-form" className="btn btn-farm" disabled={payBusy}>
              {payBusy ? 'Saving…' : 'Save Payout'}
            </button>
          </>
        }
      >
        {payError && <ErrorAlert error={{ message: payError }} />}
        {payTarget && (
          <>
            <div className="calc-box mb-3">
              <div className="calc-row">
                <span className="muted">Gross machine amount</span>
                <strong>{inr(payTarget.grossMachineAmount)}</strong>
              </div>
              <div className="calc-row">
                <span className="muted">Less: machine expenses</span>
                <strong className="text-danger">− {inr(payTarget.totalExpensesDeducted)}</strong>
              </div>
              <div className="calc-row">
                <span className="muted">Net payable to owner</span>
                <strong>{inr(payTarget.netPayable)}</strong>
              </div>
              <div className="calc-row">
                <span className="muted">Already paid</span>
                <strong>{inr(payTarget.paidAmount)}</strong>
              </div>
              <div className="calc-row total">
                <span>Pending now</span>
                <span className="text-danger">{inr(Math.max(0, payTarget.pendingAmount))}</span>
              </div>
            </div>
            <form id="payout-form" onSubmit={submitPayout} noValidate>
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center">
                  <label className="form-label mb-0">Payout Amount (₹) *</label>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-farm py-0"
                    onClick={() => setPayForm((f) => ({ ...f, amount: String(Math.max(0, payTarget.pendingAmount)) }))}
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
                    max={payTarget.pendingAmount}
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
                <label className="form-label">Note</label>
                <input className="form-control" placeholder="e.g., Cash paid at yard" value={payForm.note} onChange={(e) => setPayForm({ ...payForm, note: e.target.value })} />
              </div>
            </form>
          </>
        )}
      </Modal>
    </>
  );
}
