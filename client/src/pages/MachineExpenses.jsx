import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, SuccessAlert } from '../components/Common.jsx';
import { EXPENSE_CATEGORIES, fmtDateTime, inr, nowStr, toInputDateTime } from '../utils.js';

const emptyForm = { machine: '', category: 'DIESEL', amount: '', expenseDate: nowStr(), description: '', receiptUrl: '' };

export default function MachineExpenses() {
  const [expenses, setExpenses] = useState([]);
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [machineFilter, setMachineFilter] = useState('');
  const [archived, setArchived] = useState(false);

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);

  const loadMachines = useCallback(async () => {
    try {
      const [active, arch] = await Promise.all([api.get('/machines'), api.get('/machines', { archived: 'true' })]);
      setMachines([...active, ...arch]);
    } catch {
      // shown via expense load error if relevant
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setExpenses(await api.get('/expenses', { machineId: machineFilter, archived: archived ? 'true' : 'false' }));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [machineFilter, archived]);

  useEffect(() => {
    loadMachines();
  }, [loadMachines]);

  useEffect(() => {
    load();
  }, [load]);

  const total = useMemo(() => expenses.reduce((a, e) => a + e.amount, 0), [expenses]);

  const openAdd = () => {
    setForm({ ...emptyForm, expenseDate: nowStr(), machine: machineFilter || '' });
    setFormError('');
    setModal({ mode: 'add' });
  };

  const openEdit = (e) => {
    setForm({
      machine: e.machine?._id || e.machine || '',
      category: e.category,
      amount: String(e.amount ?? ''),
      expenseDate: e.expenseDate ? toInputDateTime(e.expenseDate) : nowStr(),
      description: e.description || '',
      receiptUrl: e.receiptUrl || '',
    });
    setFormError('');
    setModal({ mode: 'edit', expense: e });
  };

  const save = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.machine) return setFormError('Select the machine for this expense.');
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) return setFormError('Amount must be greater than 0.');
    if (!form.expenseDate) return setFormError('Select the expense date and time.');
    if (form.receiptUrl && !/^https?:\/\//i.test(form.receiptUrl.trim())) {
      return setFormError('Receipt URL must start with http:// or https://');
    }
    setSaving(true);
    try {
      const payload = { ...form, amount, receiptUrl: form.receiptUrl.trim() };
      if (modal.mode === 'add') {
        await api.post('/expenses', payload);
        setSuccess('Expense added. Settlement recalculated.');
      } else {
        await api.put(`/expenses/${modal.expense._id}`, payload);
        setSuccess('Expense updated. Settlement recalculated.');
      }
      setModal(null);
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmArchive = async () => {
    const e = archiveTarget;
    setArchiveTarget(null);
    try {
      await api.delete(`/expenses/${e._id}`);
      setSuccess('Expense archived. Settlement recalculated.');
      load();
    } catch (err) {
      setError(err);
    }
  };

  const selectedMachine = machines.find((m) => m._id === form.machine);

  return (
    <>
      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      <ErrorAlert error={error} onRetry={load} />

      <div className="page-head">
        <span className="small muted">
          {expenses.length} expense(s) · {inr(total)}
        </span>
        <button type="button" className="btn btn-farm btn-sm" onClick={openAdd}>
          <i className="bi bi-plus-lg" /> Add Expense
        </button>
      </div>

      <div className="d-flex gap-2 mb-3 flex-wrap">
        <select
          className="form-select flex-grow-1"
          style={{ flexBasis: 160 }}
          value={machineFilter}
          onChange={(e) => setMachineFilter(e.target.value)}
          aria-label="Filter by machine"
        >
          <option value="">All machines</option>
          {machines.map((m) => (
            <option key={m._id} value={m._id}>
              {m.name} ({m.ownership === 'AGENCY' ? 'Owned' : 'Rented'})
            </option>
          ))}
        </select>
        <div className="segmented">
          <button type="button" className={!archived ? 'active' : ''} onClick={() => setArchived(false)}>
            Active
          </button>
          <button type="button" className={archived ? 'active' : ''} onClick={() => setArchived(true)}>
            Archived
          </button>
        </div>
      </div>

      {loading && expenses.length === 0 ? (
        <Loading label="Loading expenses…" />
      ) : expenses.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-receipt-cutoff" title={archived ? 'No archived expenses' : 'No expenses found'}>
            {archived ? 'Archived expenses appear here.' : 'Add diesel, repairs, driver or other costs.'}
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack" style={{ opacity: loading ? 0.6 : 1 }}>
          {expenses.map((e) => (
            <div className="list-card" key={e._id}>
              <div className="list-avatar muted">
                <i className={`bi ${EXPENSE_CATEGORIES[e.category]?.icon || 'bi-dot'}`} />
              </div>
              <div className="list-main">
                <div className="list-title">
                  {EXPENSE_CATEGORIES[e.category]?.label || e.category} <span className="muted fw-normal">· {inr(e.amount)}</span>
                </div>
                <div className="list-sub">
                  {e.machine?.name || 'Machine'} · {fmtDateTime(e.expenseDate)}
                </div>
                <div className="list-sub">
                  {e.description}
                  {e.receiptUrl && (
                    <>
                      {e.description ? ' · ' : ''}
                      <a href={e.receiptUrl} target="_blank" rel="noreferrer">
                        Receipt
                      </a>
                    </>
                  )}
                </div>
                <div className="mt-2">
                  {e.machine?.ownership === 'RENTED' ? (
                    <span className="pill pill-wheat">Owner payout reduced</span>
                  ) : (
                    <span className="pill pill-green">Agency cost</span>
                  )}
                </div>
              </div>
              <div className="list-side d-flex flex-column gap-1">
                <div className="list-amount money-danger">{inr(e.amount)}</div>
                {!archived && (
                  <div className="d-flex gap-1">
                    <button type="button" className="btn btn-outline-farm icon-action" onClick={() => openEdit(e)} aria-label="Edit expense">
                      <i className="bi bi-pencil" />
                    </button>
                    <button type="button" className="btn btn-danger-soft icon-action" onClick={() => setArchiveTarget(e)} aria-label="Archive expense">
                      <i className="bi bi-archive" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="small muted mt-3">
        <i className="bi bi-info-circle me-1" /> Rented machine expenses reduce the owner payout. Agency machine expenses reduce agency profit.
      </div>

      <Modal
        open={Boolean(modal)}
        title={modal?.mode === 'edit' ? 'Edit Expense' : 'Add Expense'}
        onClose={() => setModal(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button type="submit" form="expense-form" className="btn btn-farm" disabled={saving}>
              {saving ? 'Saving…' : modal?.mode === 'edit' ? 'Save Changes' : 'Add Expense'}
            </button>
          </>
        }
      >
        {formError && <ErrorAlert error={{ message: formError }} />}
        <form id="expense-form" onSubmit={save} noValidate>
          <div className="mb-3">
            <label className="form-label">Machine *</label>
            <select className="form-select" value={form.machine} onChange={(e) => setForm({ ...form, machine: e.target.value })}>
              <option value="">Choose machine</option>
              {machines.map((m) => (
                <option key={m._id} value={m._id}>
                  {m.name} · {m.ownership === 'AGENCY' ? 'Agency owned' : `Rented · ${m.ownerName || 'owner'}`}
                </option>
              ))}
            </select>
            {selectedMachine && (
              <div className="form-hint">
                {selectedMachine.ownership === 'RENTED'
                  ? `Deducted from ${selectedMachine.ownerName || 'the owner'}'s payout.`
                  : 'Agency cost. Reduces agency profit.'}
              </div>
            )}
          </div>
          <div className="row g-2 mb-3">
            <div className="col-6">
              <label className="form-label">Category *</label>
              <select className="form-select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {Object.entries(EXPENSE_CATEGORIES).map(([val, meta]) => (
                  <option key={val} value={val}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6">
              <label className="form-label">Amount (₹) *</label>
              <div className="input-group">
                <span className="input-group-text">₹</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  className="form-control"
                  placeholder="e.g., 1500"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
              </div>
            </div>
          </div>
          <div className="mb-3">
            <label className="form-label">Expense Date &amp; Time *</label>
            <input type="datetime-local" className="form-control" max={nowStr()} value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} />
          </div>
          <div className="mb-3">
            <label className="form-label">Description</label>
            <textarea className="form-control" rows="2" placeholder="e.g., Diesel refill" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Receipt URL (optional)</label>
            <input className="form-control" placeholder="https://…" value={form.receiptUrl} onChange={(e) => setForm({ ...form, receiptUrl: e.target.value })} />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(archiveTarget)}
        title="Archive Expense"
        onClose={() => setArchiveTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setArchiveTarget(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger-soft" onClick={confirmArchive}>
              Archive
            </button>
          </>
        }
      >
        <p className="mb-0">
          Archive this {archiveTarget ? inr(archiveTarget.amount) : ''} expense ({archiveTarget ? EXPENSE_CATEGORIES[archiveTarget.category]?.label : ''})? The
          settlement and agency profit are recalculated.
        </p>
      </Modal>
    </>
  );
}
