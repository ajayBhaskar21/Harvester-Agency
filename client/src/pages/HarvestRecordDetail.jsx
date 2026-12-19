import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, Pill, StatusPill, SuccessAlert } from '../components/Common.jsx';
import {
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  PRICING_TYPES,
  RECORD_STATUS,
  daysLabel,
  fmtDateTime,
  inr,
  nowStr,
  rateText,
  toInputDateTime,
  uploadDescription,
  waLink,
} from '../utils.js';

const uuid = () => {
  try {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  } catch {
    // fall through
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export default function HarvestRecordDetail() {
  const { id } = useParams();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(location.state?.flash || '');
  const [waBusy, setWaBusy] = useState(false);

  // Payment modal
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', paidAt: nowStr(), referenceNote: '' });
  const [payKey, setPayKey] = useState('');
  const [payError, setPayError] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  // Close modal
  const [closeOpen, setCloseOpen] = useState(false);
  const [writeOffChecked, setWriteOffChecked] = useState(false);
  const [closeError, setCloseError] = useState('');
  const [closeBusy, setCloseBusy] = useState(false);

  // Edit modal
  const [editOpen, setEditOpen] = useState(false);
  const [farmers, setFarmers] = useState([]);
  const [machines, setMachines] = useState([]);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editLoadError, setEditLoadError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.get(`/harvest-records/${id}`));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (location.state?.flash) {
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const record = data;
  const isOpen = record?.recordStatus === 'OPEN';
  const pending = Number(record?.farmerPendingAmount || 0);
  const paidPct = record?.totalFarmerAmount > 0 ? Math.min(100, Math.round((record.farmerPaidAmount / record.totalFarmerAmount) * 100)) : 0;

  /* -------- Payment actions -------- */
  const openPay = () => {
    setPayForm({ amount: String(pending), method: 'CASH', paidAt: nowStr(), referenceNote: '' });
    setPayKey(uuid());
    setPayError('');
    setPayOpen(true);
  };

  const submitPayment = async (e) => {
    e.preventDefault();
    setPayError('');
    const amount = Number(payForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError('Enter a payment amount greater than 0.');
      return;
    }
    if (amount > pending + 0.005) {
      setPayError(`Amount cannot be more than the pending balance (${inr(pending)}).`);
      return;
    }
    setPayBusy(true);
    try {
      await api.post(`/harvest-records/${id}/payments`, {
        amount,
        method: payForm.method,
        paidAt: payForm.paidAt || nowStr(),
        referenceNote: payForm.referenceNote,
        idempotencyKey: payKey,
      });
      setPayOpen(false);
      setSuccess(`Payment of ${inr(amount)} recorded.`);
      await load();
    } catch (err) {
      setPayError(err.message);
    } finally {
      setPayBusy(false);
    }
  };

  /* -------- WhatsApp -------- */
  const sendWhatsApp = async () => {
    setError(null);
    setWaBusy(true);
    let win = null;
    try {
      win = window.open('about:blank', '_blank');
    } catch {
      win = null;
    }
    try {
      const res = await api.post(`/harvest-records/${id}/whatsapp`);
      if (win && !win.closed) win.location.href = res.whatsappUrl;
      else window.open(res.whatsappUrl, '_blank', 'noopener');
      setSuccess('WhatsApp opened with the latest balance. Press Send inside WhatsApp. Logged as "Link opened".');
      await load();
    } catch (err) {
      if (win && !win.closed) win.close();
      setError(err);
    } finally {
      setWaBusy(false);
    }
  };

  /* -------- Close record -------- */
  const openClose = () => {
    setWriteOffChecked(false);
    setCloseError('');
    setCloseOpen(true);
  };

  const submitClose = async () => {
    setCloseError('');
    setCloseBusy(true);
    try {
      await api.patch(`/harvest-records/${id}/close`, pending > 0.005 ? { writeOff: true } : {});
      setCloseOpen(false);
      setSuccess(pending > 0.005 ? `Record closed as WRITTEN OFF with ${inr(pending)} unpaid.` : 'Record closed as SETTLED.');
      await load();
    } catch (err) {
      setCloseError(err.message);
    } finally {
      setCloseBusy(false);
    }
  };

  /* -------- Edit record -------- */
  const openEdit = async () => {
    setEditError('');
    setEditLoadError('');
    setEditForm({
      farmerId: record.farmer?._id || '',
      machineId: record.machine?._id || '',
      harvestDate: toInputDateTime(record.harvestDate),
      acres: String(record.acres ?? ''),
      farmerPricingType: record.farmerPricingType,
      farmerRate: String(record.farmerRate ?? ''),
      machinePricingType: record.machinePricingType,
      machineRate: String(record.machineRate ?? ''),
      remarks: record.remarks || '',
    });
    setEditOpen(true);
    if (farmers.length === 0 || machines.length === 0) {
      try {
        const [f, m] = await Promise.all([api.get('/farmers'), api.get('/machines')]);
        setFarmers(f);
        setMachines(m);
      } catch (err) {
        setEditLoadError(err.message);
      }
    }
  };

  const editMachine = useMemo(() => machines.find((m) => m._id === editForm?.machineId), [machines, editForm]);
  const editIsAgency = editMachine?.ownership === 'AGENCY';
  const editFarmerTotal = editForm
    ? editForm.farmerPricingType === 'PER_ACRE'
      ? (Number(editForm.acres) || 0) * (Number(editForm.farmerRate) || 0)
      : Number(editForm.farmerRate) || 0
    : 0;
  const editMachineTotal = editForm
    ? editIsAgency
      ? 0
      : editForm.machinePricingType === 'PER_ACRE'
        ? (Number(editForm.acres) || 0) * (Number(editForm.machineRate) || 0)
        : Number(editForm.machineRate) || 0
    : 0;

  const submitEdit = async (e) => {
    e.preventDefault();
    setEditError('');
    const ef = editForm;
    if (!ef.farmerId) return setEditError('Select a farmer.');
    if (!ef.machineId) return setEditError('Select a machine.');
    if (!ef.harvestDate) return setEditError('Select the harvest date.');
    if (!ef.acres || Number(ef.acres) <= 0) return setEditError('Acres must be greater than 0.');
    if (ef.farmerRate === '' || Number(ef.farmerRate) < 0) return setEditError('Enter the farmer rate.');
    if (editIsAgency === false && (ef.machineRate === '' || Number(ef.machineRate) < 0)) return setEditError('Enter the machine rate.');
    if (editFarmerTotal + 0.005 < record.farmerPaidAmount) {
      return setEditError(`New farmer total (${inr(editFarmerTotal)}) is less than the amount already paid (${inr(record.farmerPaidAmount)}).`);
    }
    setEditBusy(true);
    try {
      await api.put(`/harvest-records/${id}`, {
        farmerId: ef.farmerId,
        machineId: ef.machineId,
        harvestDate: ef.harvestDate,
        acres: Number(ef.acres),
        farmerPricingType: ef.farmerPricingType,
        farmerRate: Number(ef.farmerRate),
        machinePricingType: editIsAgency ? 'FIXED' : ef.machinePricingType,
        machineRate: editIsAgency ? 0 : Number(ef.machineRate),
        remarks: ef.remarks,
      });
      setEditOpen(false);
      setSuccess('Record updated. Pending balance recalculated.');
      await load();
    } catch (err) {
      setEditError(err.message);
    } finally {
      setEditBusy(false);
    }
  };

  if (loading && !data) return <Loading label="Loading record…" />;
  if (error && !data) {
    return (
      <>
        <ErrorAlert error={error} onRetry={load} />
        <Link to="/harvest-records" className="btn btn-outline-farm">
          <i className="bi bi-arrow-left" /> Harvest Records
        </Link>
      </>
    );
  }

  const messages = record.whatsappMessages || [];
  const history = messages.map((m, idx) => ({ ...m, idx })).reverse();
  const farmer = record.farmer;
  const machine = record.machine;
  const payments = record.payments || [];

  return (
    <>
      <Link to="/harvest-records" className="back-link">
        <i className="bi bi-arrow-left" /> Harvest Records
      </Link>

      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      {error && <ErrorAlert error={error} onRetry={load} />}

      {/* Header card */}
      <div className="farm-card mb-3">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-start gap-2">
            <div className="min-w-0">
              <div className="list-title" style={{ fontSize: '1.08rem' }}>
                {farmer?.name || 'Farmer'} <span className="muted fw-normal">#{record.recordCode}</span>
              </div>
              <div className="list-sub">
                {farmer?.phone}
                {farmer?.village ? ` · ${farmer.village}` : ''}
              </div>
              <div className="list-sub">
                {fmtDateTime(record.harvestDate)} · {daysLabel(record.daysSinceHarvest ?? 0)}
              </div>
            </div>
          </div>
          <div className="d-flex gap-1 flex-wrap mt-2">
            <StatusPill map={PAYMENT_STATUS} value={record.paymentStatus} />
            <StatusPill map={RECORD_STATUS} value={record.recordStatus} />
            {record.closeReason === 'WRITTEN_OFF' && <Pill tone="danger">Written off</Pill>}
          </div>

          <div className="d-flex gap-2 mt-3">
            <a href={`tel:${farmer?.phone || ''}`} className="btn btn-outline-farm btn-sm flex-fill">
              <i className="bi bi-telephone" /> Call
            </a>
            <a href={waLink(farmer?.phone || '')} target="_blank" rel="noreferrer" className="btn btn-outline-farm btn-sm flex-fill">
              <i className="bi bi-whatsapp" /> Chat
            </a>
            <Link to={`/farmers/${farmer?._id}`} className="btn btn-outline-farm btn-sm flex-fill">
              <i className="bi bi-person" /> Profile
            </Link>
          </div>
        </div>
      </div>

      {/* Amounts */}
      <div className="farm-card mb-3">
        <div className="card-body">
          <div className="stat-strip cols-3 mb-2">
            <div className="stat-tile">
              <div className="label">Total Bill</div>
              <div className="value">{inr(record.totalFarmerAmount)}</div>
            </div>
            <div className="stat-tile good">
              <div className="label">Paid</div>
              <div className="value">{inr(record.farmerPaidAmount)}</div>
            </div>
            <div className={`stat-tile ${pending > 0 ? 'alert' : 'good'}`}>
              <div className="label">Pending</div>
              <div className="value">{inr(pending)}</div>
            </div>
          </div>
          <div className="rec-bar">
            <span style={{ width: `${paidPct}%` }} />
          </div>
          <div className="small muted mt-1">{paidPct}% collected</div>
        </div>
      </div>

      {/* Actions */}
      {isOpen ? (
        <div className="action-grid mb-3">
          <button type="button" className="btn btn-farm btn-sm" onClick={openPay} disabled={pending <= 0.005}>
            <i className="bi bi-cash-coin" /> Payment
          </button>
          <button type="button" className="btn btn-wa btn-sm" onClick={sendWhatsApp} disabled={waBusy}>
            {waBusy ? <span className="spinner-border spinner-border-sm" /> : <i className="bi bi-whatsapp" />}
            {messages.length === 0 ? 'WhatsApp' : 'Remind'}
          </button>
          <button type="button" className="btn btn-outline-farm btn-sm" onClick={openEdit}>
            <i className="bi bi-pencil" /> Edit
          </button>
          <button type="button" className="btn btn-danger-soft btn-sm" onClick={openClose}>
            <i className="bi bi-lock" /> Close
          </button>
        </div>
      ) : (
        <div className="farm-alert farm-alert-info mb-3">
          <i className="bi bi-lock-fill" />
          <div className="small">
            Closed{record.closeReason === 'WRITTEN_OFF' ? ` as write-off (${inr(record.farmerPendingAmount)} unpaid)` : ' as settled'}
            {record.closedAt ? ` on ${fmtDateTime(record.closedAt)}` : ''}. This record is locked.
          </div>
        </div>
      )}
      {isOpen && pending <= 0.005 && (
        <div className="farm-alert farm-alert-success mb-3">
          <i className="bi bi-check2-circle" />
          <div className="small">Fully paid — ready to close as settled.</div>
        </div>
      )}

      {/* Details */}
      <div className="farm-card mb-3">
        <div className="card-body">
          <div className="form-card-title">
            <i className="bi bi-info-circle" /> Details
          </div>
          <div className="info-grid">
            <div className="item">
              <div className="k">Acres</div>
              <div className="v">{record.acres}</div>
            </div>
            <div className="item">
              <div className="k">Harvest Date &amp; Time</div>
              <div className="v">{fmtDateTime(record.harvestDate)}</div>
            </div>
            <div className="item">
              <div className="k">Farmer Rate</div>
              <div className="v">
                {rateText(record.farmerPricingType, record.farmerRate)}
                <span className="muted small"> ({PRICING_TYPES[record.farmerPricingType]})</span>
              </div>
            </div>
            <div className="item">
              <div className="k">Machine</div>
              <div className="v">
                {machine?.name || 'Machine'}
                <span className="muted small"> · {machine?.ownership === 'RENTED' ? 'Rented' : 'Agency owned'}</span>
              </div>
            </div>
            <div className="item">
              <div className="k">Machine Pricing</div>
              <div className="v">
                {record.machinePricingType === 'FIXED' && record.machineRate === 0 && machine?.ownership === 'AGENCY'
                  ? 'No owner payout'
                  : rateText(record.machinePricingType, record.machineRate)}
              </div>
            </div>
            <div className="item">
              <div className="k">Machine Amount</div>
              <div className="v money">{inr(record.totalMachineAmount)}</div>
            </div>
            <div className="item">
              <div className="k">Created</div>
              <div className="v">{fmtDateTime(record.createdAt)}</div>
            </div>
            {record.closedAt && (
              <div className="item">
                <div className="k">Closed</div>
                <div className="v">{fmtDateTime(record.closedAt)}</div>
              </div>
            )}
          </div>
          {record.remarks && (
            <div className="mt-3">
              <div className="k small fw-bold text-uppercase muted">Remarks</div>
              <div className="mt-1">{record.remarks}</div>
            </div>
          )}
          {machine?.ownership === 'RENTED' && (
            <div className="small muted mt-3">
              <i className="bi bi-info-circle me-1" /> Expenses on this machine reduce the owner payout.{' '}
              <Link to="/machine-settlements">View settlements</Link>
            </div>
          )}
        </div>
      </div>

      {/* Payment history */}
      <div className="section-head">
        <h2>Payment History</h2>
        <span className="small muted">{payments.length} payment(s)</span>
      </div>
      {payments.length === 0 ? (
        <div className="farm-card mb-3">
          <EmptyState icon="bi-cash" title="No payments yet">
            Use Payment above when the farmer pays (full or partial).
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack mb-3">
          {payments.map((p) => (
            <div className="list-card" key={p._id}>
              <div className="list-avatar wheat">
                <i className="bi bi-cash-coin" />
              </div>
              <div className="list-main">
                <div className="list-title">
                  {fmtDateTime(p.paidAt)} <span className="muted fw-normal">· {uploadDescription(p.method)}</span>
                </div>
                {p.referenceNote && <div className="list-sub">{p.referenceNote}</div>}
              </div>
              <div className="list-side">
                <div className="list-amount money-success">+{inr(p.amount)}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* WhatsApp history */}
      <div className="section-head">
        <h2>WhatsApp History</h2>
        <span className="small muted">{messages.length} message(s)</span>
      </div>
      {history.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-whatsapp" title="No WhatsApp messages yet">
            Tap WhatsApp above to prepare the message.
          </EmptyState>
        </div>
      ) : (
        <div>
          {history.map((m) => (
            <div className="wa-history-item" key={m._id || m.idx}>
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <Pill tone={m.messageType === 'INITIAL' ? 'green' : 'wheat'}>
                  <i className={`bi ${m.messageType === 'INITIAL' ? 'bi-send-fill' : 'bi-bell-fill'}`} />
                  {m.idx === 0 ? 'Initial Message' : `${ordinal(m.idx)} Reminder`}
                </Pill>
                <span className="small muted">{fmtDateTime(m.openedAt)}</span>
              </div>
              <div className="small muted mt-2">
                Total {inr(m.amount)} · Paid {inr(m.paidAmount)} · Pending{' '}
                <strong className={m.pendingAmount > 0 ? 'text-danger' : 'text-success'}>{inr(m.pendingAmount)}</strong>
              </div>
              <div className="wa-msg">{m.messageContent}</div>
              <div className="small muted mt-2">
                <i className="bi bi-box-arrow-up-right me-1" /> Link opened (delivery is confirmed only when you press Send)
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Payment modal */}
      <Modal
        open={payOpen}
        title={`Record Payment — #${record.recordCode}`}
        onClose={() => !payBusy && setPayOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setPayOpen(false)} disabled={payBusy}>
              Cancel
            </button>
            <button type="submit" form="payment-form" className="btn btn-farm" disabled={payBusy}>
              {payBusy ? 'Saving…' : 'Save Payment'}
            </button>
          </>
        }
      >
        {payError && <ErrorAlert error={{ message: payError }} />}
        <div className="calc-box mb-3">
          <div className="calc-row">
            <span className="muted">Total bill</span>
            <strong>{inr(record.totalFarmerAmount)}</strong>
          </div>
          <div className="calc-row">
            <span className="muted">Already paid</span>
            <strong>{inr(record.farmerPaidAmount)}</strong>
          </div>
          <div className="calc-row total">
            <span>Pending now</span>
            <span className="text-danger">{inr(pending)}</span>
          </div>
        </div>
        <form id="payment-form" onSubmit={submitPayment} noValidate>
          <div className="mb-3">
            <div className="d-flex justify-content-between align-items-center">
              <label className="form-label mb-0">Payment Amount (₹) *</label>
              <button type="button" className="btn btn-sm btn-outline-farm py-0" onClick={() => setPayForm((f) => ({ ...f, amount: String(pending) }))}>
                Full pending
              </button>
            </div>
            <div className="input-group mt-1">
              <span className="input-group-text">₹</span>
              <input
                type="number"
                min="1"
                step="0.01"
                max={pending}
                inputMode="decimal"
                className="form-control"
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                autoFocus
              />
            </div>
            <div className="form-hint">Maximum {inr(pending)}. A partial payment keeps the balance pending.</div>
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
              placeholder="e.g., UPI ref 4821"
              value={payForm.referenceNote}
              onChange={(e) => setPayForm({ ...payForm, referenceNote: e.target.value })}
            />
          </div>
        </form>
      </Modal>

      {/* Close modal */}
      <Modal
        open={closeOpen}
        title={`Close Record #${record.recordCode}`}
        onClose={() => !closeBusy && setCloseOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setCloseOpen(false)} disabled={closeBusy}>
              Cancel
            </button>
            <button
              type="button"
              className={`btn ${pending > 0.005 ? 'btn-danger-soft' : 'btn-farm'}`}
              onClick={submitClose}
              disabled={closeBusy || (pending > 0.005 && !writeOffChecked)}
            >
              {closeBusy ? 'Closing…' : pending > 0.005 ? 'Close as Written Off' : 'Mark Settled & Close'}
            </button>
          </>
        }
      >
        {closeError && <ErrorAlert error={{ message: closeError }} />}
        {pending <= 0.005 ? (
          <p className="mb-0">
            The full amount is collected. Close this record as <strong>SETTLED</strong>? Closed records cannot be edited or receive new payments.
          </p>
        ) : (
          <>
            <div className="farm-alert farm-alert-warn mb-3">
              <i className="bi bi-exclamation-triangle-fill" />
              <div>
                <strong>{inr(pending)}</strong> is still pending. Closing now marks the record as <strong>WRITTEN_OFF</strong>. The unpaid amount stays on the record and
                the farmer&apos;s pending dues go down by {inr(pending)}.
              </div>
            </div>
            <div className="form-check">
              <input
                className="form-check-input"
                type="checkbox"
                id="writeoff-check"
                checked={writeOffChecked}
                onChange={(e) => setWriteOffChecked(e.target.checked)}
              />
              <label className="form-check-label" htmlFor="writeoff-check">
                I confirm closing this record with {inr(pending)} unpaid (write-off).
              </label>
            </div>
          </>
        )}
      </Modal>

      {/* Edit modal */}
      <Modal
        open={editOpen}
        title={`Edit Record #${record.recordCode}`}
        onClose={() => !editBusy && setEditOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setEditOpen(false)} disabled={editBusy}>
              Cancel
            </button>
            <button type="submit" form="edit-record-form" className="btn btn-farm" disabled={editBusy || !editForm}>
              {editBusy ? 'Saving…' : 'Save Changes'}
            </button>
          </>
        }
      >
        {editError && <ErrorAlert error={{ message: editError }} />}
        {editLoadError && <ErrorAlert error={{ message: editLoadError }} />}
        {editForm && (
          <form id="edit-record-form" onSubmit={submitEdit} noValidate>
            <div className="row g-2">
              <div className="col-12">
                <label className="form-label">Farmer</label>
                <select className="form-select" value={editForm.farmerId} onChange={(e) => setEditForm({ ...editForm, farmerId: e.target.value })}>
                  <option value="">Choose farmer</option>
                  {farmer && !farmers.some((f) => f._id === farmer._id) && (
                    <option value={farmer._id}>
                      {farmer.name || 'Farmer'} · {farmer.phone} (current)
                    </option>
                  )}
                  {farmers.map((f) => (
                    <option key={f._id} value={f._id}>
                      {f.name || 'Farmer'} · {f.phone}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-12">
                <label className="form-label">Machine</label>
                <select
                  className="form-select"
                  value={editForm.machineId}
                  onChange={(e) => {
                    const m = machines.find((x) => x._id === e.target.value);
                    if (m && m.ownership === 'AGENCY') {
                      setEditForm({ ...editForm, machineId: e.target.value, machinePricingType: 'FIXED', machineRate: '0' });
                    } else {
                      setEditForm({ ...editForm, machineId: e.target.value });
                    }
                  }}
                >
                  <option value="">Choose machine</option>
                  {machine && !machines.some((m) => m._id === machine._id) && (
                    <option value={machine._id}>
                      {machine.name} ({machine.ownership === 'AGENCY' ? 'Agency owned' : 'Rented'}) (current)
                    </option>
                  )}
                  {machines.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.name} · {m.ownership === 'AGENCY' ? 'Agency owned' : 'Rented'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-6">
                <label className="form-label">Harvest Date &amp; Time</label>
                <input type="datetime-local" className="form-control" max={nowStr()} value={editForm.harvestDate} onChange={(e) => setEditForm({ ...editForm, harvestDate: e.target.value })} />
              </div>
              <div className="col-6">
                <label className="form-label">Acres</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  className="form-control"
                  value={editForm.acres}
                  onChange={(e) => setEditForm({ ...editForm, acres: e.target.value })}
                />
              </div>
              <div className="col-6">
                <label className="form-label">Farmer Pricing</label>
                <select className="form-select" value={editForm.farmerPricingType} onChange={(e) => setEditForm({ ...editForm, farmerPricingType: e.target.value })}>
                  <option value="PER_ACRE">Per Acre</option>
                  <option value="FIXED">Fixed</option>
                </select>
              </div>
              <div className="col-6">
                <label className="form-label">{editForm.farmerPricingType === 'PER_ACRE' ? 'Farmer Rate / Acre (₹)' : 'Fixed Farmer Amount (₹)'}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  className="form-control"
                  value={editForm.farmerRate}
                  onChange={(e) => setEditForm({ ...editForm, farmerRate: e.target.value })}
                />
              </div>
              <div className="col-6">
                <label className="form-label">Machine Pricing</label>
                <select
                  className="form-select"
                  value={editIsAgency ? 'FIXED' : editForm.machinePricingType}
                  disabled={editIsAgency}
                  onChange={(e) => setEditForm({ ...editForm, machinePricingType: e.target.value })}
                >
                  <option value="PER_ACRE">Per Acre</option>
                  <option value="PER_DAY">Per Day</option>
                  <option value="FIXED">Fixed</option>
                </select>
              </div>
              <div className="col-6">
                <label className="form-label">
                  {editForm.machinePricingType === 'PER_ACRE' ? 'Machine Rate / Acre (₹)' : editForm.machinePricingType === 'PER_DAY' ? 'Machine Rate / Day (₹)' : 'Fixed Machine Amount (₹)'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  className="form-control"
                  value={editIsAgency ? '0' : editForm.machineRate}
                  disabled={editIsAgency}
                  onChange={(e) => setEditForm({ ...editForm, machineRate: e.target.value })}
                />
              </div>
              <div className="col-12">
                <label className="form-label">Remarks</label>
                <input className="form-control" value={editForm.remarks} onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })} />
              </div>
              <div className="col-12">
                <div className="calc-box">
                  <div className="calc-row">
                    <span className="muted">New farmer total</span>
                    <strong>{inr(editFarmerTotal)}</strong>
                  </div>
                  <div className="calc-row">
                    <span className="muted">New machine amount (gross)</span>
                    <strong>{inr(editMachineTotal)}</strong>
                  </div>
                  <div className="calc-row total">
                    <span>New pending</span>
                    <span>{inr(Math.max(0, editFarmerTotal - record.farmerPaidAmount))}</span>
                  </div>
                  <div className="small muted mt-2">Already paid {inr(record.farmerPaidAmount)}. New total cannot be less than the paid amount.</div>
                </div>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
