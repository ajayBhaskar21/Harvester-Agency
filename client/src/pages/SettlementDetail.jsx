import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, Pill, StatusPill, SuccessAlert } from '../components/Common.jsx';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, SETTLEMENT_STATUS, fmtDateTime, inr, nowStr, rateText, uploadDescription } from '../utils.js';

export default function SettlementDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');

  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', paidAt: nowStr(), note: '' });
  const [payError, setPayError] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.get(`/machine-settlements/${id}`));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const openPay = () => {
    setPayForm({ amount: String(Math.max(0, data.settlement.pendingAmount)), method: 'CASH', paidAt: nowStr(), note: '' });
    setPayError('');
    setPayOpen(true);
  };

  const submitPayout = async (e) => {
    e.preventDefault();
    setPayError('');
    const amount = Number(payForm.amount);
    const pending = data.settlement.pendingAmount;
    if (!Number.isFinite(amount) || amount <= 0) return setPayError('Enter a payout amount greater than 0.');
    if (amount > pending + 0.005) return setPayError(`Payout cannot be more than the pending amount (${inr(pending)}).`);
    setPayBusy(true);
    try {
      await api.post(`/machine-settlements/${id}/payments`, {
        amount,
        method: payForm.method,
        paidAt: payForm.paidAt || nowStr(),
        note: payForm.note,
      });
      setPayOpen(false);
      setSuccess(`Payout of ${inr(amount)} recorded.`);
      await load();
    } catch (err) {
      setPayError(err.message);
    } finally {
      setPayBusy(false);
    }
  };

  if (loading && !data) return <Loading label="Loading settlement…" />;
  if (error && !data) {
    return (
      <>
        <ErrorAlert error={error} onRetry={load} />
        <Link to="/machine-settlements" className="btn btn-outline-farm">
          <i className="bi bi-arrow-left" /> Back to Settlements
        </Link>
      </>
    );
  }

  const { settlement: s, records, expenses } = data;
  const machine = s.machine;
  const payments = [...(s.payments || [])].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
  const pending = s.pendingAmount;

  return (
    <>
      <Link to="/machine-settlements" className="back-link">
        <i className="bi bi-arrow-left" /> Settlements
      </Link>

      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      {error && <ErrorAlert error={error} onRetry={load} />}

      <div className="farm-card mb-3">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-start gap-2">
            <div className="min-w-0">
              <div className="list-title" style={{ fontSize: '1.08rem' }}>
                {machine?.name || 'Machine'}
              </div>
              <div className="list-sub">
                {s.ownerName || machine?.ownerName || 'Owner'}
                {machine?.ownerPhone ? ` · ${machine.ownerPhone}` : ''}
              </div>
              <div className="list-sub">
                {s.totalAcres} acres · {records.length} job(s)
              </div>
            </div>
            <StatusPill map={SETTLEMENT_STATUS} value={s.status} />
          </div>

          <div className="calc-box mt-3">
            <div className="calc-row">
              <span className="muted">Gross machine amount</span>
              <strong className="money">{inr(s.grossMachineAmount)}</strong>
            </div>
            <div className="calc-row">
              <span className="muted">Less: expenses</span>
              <strong className="money money-danger">− {inr(s.totalExpensesDeducted)}</strong>
            </div>
            <div className="calc-row">
              <span className="fw-semibold">Net payable to owner</span>
              <strong className="money">{inr(s.netPayable)}</strong>
            </div>
            <div className="calc-row">
              <span className="muted">Paid to owner</span>
              <strong className="money money-success">{inr(s.paidAmount)}</strong>
            </div>
            <div className="calc-row total" style={{ color: pending > 0 ? 'var(--danger)' : 'var(--success)' }}>
              <span>Pending</span>
              <span>{inr(pending)}</span>
            </div>
          </div>

          {pending > 0.005 && (
            <button type="button" className="btn btn-farm w-100 mt-3" onClick={openPay}>
              <i className="bi bi-cash-coin" /> Record Payout ({inr(pending)} pending)
            </button>
          )}
        </div>
      </div>

      <div className="section-head">
        <h2>Owner Payouts</h2>
        <span className="small muted">{payments.length} payout(s)</span>
      </div>
      {payments.length === 0 ? (
        <div className="farm-card mb-3">
          <EmptyState icon="bi-cash" title="No payouts yet" />
        </div>
      ) : (
        <div className="list-stack mb-3">
          {payments.map((p, i) => (
            <div className="list-card" key={p._id || i}>
              <div className="list-avatar wheat">
                <i className="bi bi-cash-coin" />
              </div>
              <div className="list-main">
                <div className="list-title">
                  {fmtDateTime(p.paidAt)} <span className="muted fw-normal">· {uploadDescription(p.method)}</span>
                </div>
                {p.note && <div className="list-sub">{p.note}</div>}
              </div>
              <div className="list-side">
                <div className="list-amount money-success">{inr(p.amount)}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="section-head">
        <h2>Deducted Expenses</h2>
        <Link to="/expenses">
          <i className="bi bi-plus-lg" /> Add Expense
        </Link>
      </div>
      {expenses.length === 0 ? (
        <div className="farm-card mb-3">
          <EmptyState icon="bi-receipt" title="No expenses on this machine" />
        </div>
      ) : (
        <div className="list-stack mb-3">
          {expenses.map((e) => (
            <div className="list-card" key={e._id}>
              <div className="list-avatar muted">
                <i className={`bi ${EXPENSE_CATEGORIES[e.category]?.icon || 'bi-dot'}`} />
              </div>
              <div className="list-main">
                <div className="list-title">
                  {EXPENSE_CATEGORIES[e.category]?.label || e.category} <span className="muted fw-normal">· {fmtDateTime(e.expenseDate)}</span>
                </div>
                <div className="list-sub">{e.description || 'No description'}</div>
                {e.receiptUrl && (
                  <a href={e.receiptUrl} target="_blank" rel="noreferrer" className="small">
                    <i className="bi bi-paperclip" /> View receipt
                  </a>
                )}
              </div>
              <div className="list-side">
                <div className="list-amount money-danger">− {inr(e.amount)}</div>
              </div>
            </div>
          ))}
          <div className="d-flex justify-content-between px-1 small fw-bold">
            <span>Total deducted</span>
            <span className="money money-danger">− {inr(s.totalExpensesDeducted)}</span>
          </div>
        </div>
      )}

      <div className="section-head">
        <h2>Harvest Records</h2>
        <span className="small muted">{records.length} job(s)</span>
      </div>
      {records.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-journal" title="No harvest records yet" />
        </div>
      ) : (
        <div className="list-stack">
          {records.map((r) => (
            <Link key={r._id} to={`/harvest-records/${r._id}`} className="list-card">
              <div className="list-avatar">{r.acres} ac</div>
              <div className="list-main">
                <div className="list-title">
                  #{r.recordCode} <span className="muted fw-normal">· {r.farmer?.name || 'Farmer'}</span>
                </div>
                <div className="list-sub">
                  {fmtDateTime(r.harvestDate)} · {rateText(r.machinePricingType, r.machineRate)}
                </div>
              </div>
              <div className="list-side">
                <div className="list-amount">{inr(r.totalMachineAmount)}</div>
                <div className="small muted">farmer bill {inr(r.totalFarmerAmount)}</div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <Modal
        open={payOpen}
        title={`Record Payout — ${machine?.name || ''}`}
        onClose={() => !payBusy && setPayOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setPayOpen(false)} disabled={payBusy}>
              Cancel
            </button>
            <button type="submit" form="settlement-payout-form" className="btn btn-farm" disabled={payBusy}>
              {payBusy ? 'Saving…' : 'Save Payout'}
            </button>
          </>
        }
      >
        {payError && <ErrorAlert error={{ message: payError }} />}
        <div className="calc-box mb-3">
          <div className="calc-row">
            <span className="muted">Net payable</span>
            <strong>{inr(s.netPayable)}</strong>
          </div>
          <div className="calc-row">
            <span className="muted">Already paid</span>
            <strong>{inr(s.paidAmount)}</strong>
          </div>
          <div className="calc-row total">
            <span>Pending now</span>
            <span className="text-danger">{inr(Math.max(0, pending))}</span>
          </div>
        </div>
        <form id="settlement-payout-form" onSubmit={submitPayout} noValidate>
          <div className="mb-3">
            <div className="d-flex justify-content-between align-items-center">
              <label className="form-label mb-0">Payout Amount (₹) *</label>
              <button type="button" className="btn btn-sm btn-outline-farm py-0" onClick={() => setPayForm((f) => ({ ...f, amount: String(Math.max(0, pending)) }))}>
                Full pending
              </button>
            </div>
            <div className="input-group mt-1">
              <span className="input-group-text">₹</span>
              <input
                type="number"
                min="1"
                step="0.01"
                max={Math.max(0, pending)}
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
      </Modal>
    </>
  );
}
