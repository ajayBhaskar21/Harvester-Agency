import { useState } from 'react';
import { api } from '../api.js';
import { ErrorAlert, Modal } from './Common.jsx';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  fmtDate,
  fmtDateTime,
  inr,
  nowStr,
  toInputDateTime,
} from '../utils.js';

export const SA_TYPES = [
  { key: 'farmers', label: 'Farmers', icon: 'bi-people-fill' },
  { key: 'machines', label: 'Machines', icon: 'bi-truck' },
  { key: 'harvestRecords', label: 'Harvest Records', icon: 'bi-journal-text' },
  { key: 'expenses', label: 'Expenses', icon: 'bi-receipt-cutoff' },
  { key: 'payments', label: 'Farmer Payments', icon: 'bi-cash-coin' },
  { key: 'settlements', label: 'Settlements', icon: 'bi-wallet2' },
];

const HEADERS = {
  farmers: ['Name', 'Phone', 'Village', 'Status'],
  machines: ['Machine', 'Ownership', 'Rate', 'Status'],
  harvestRecords: ['Code', 'Farmer', 'Harvest date', 'Acres', 'Total', 'Paid', 'Pending', 'Status'],
  expenses: ['Category', 'Machine', 'Date', 'Amount'],
  payments: ['Farmer', 'Record', 'Paid on', 'Amount', 'Method'],
  settlements: ['Machine', 'Net payable', 'Paid', 'Pending', 'Status'],
};

const statusOf = (doc) => (doc.isArchived ? 'Archived' : 'Active');

function cellsFor(type, doc) {
  if (type === 'farmers') {
    return [doc.name || '—', doc.phone, doc.village || '—', statusOf(doc)];
  }
  if (type === 'machines') {
    return [
      doc.name,
      doc.ownership === 'AGENCY' ? 'Agency owned' : 'Rented',
      doc.rate ? inr(doc.rate) : '—',
      doc.isArchived ? 'Archived' : doc.status,
    ];
  }
  if (type === 'harvestRecords') {
    return [
      doc.recordCode || '—',
      doc.farmer?.name || '—',
      fmtDate(doc.harvestDate),
      doc.acres,
      inr(doc.totalFarmerAmount),
      inr(doc.farmerPaidAmount),
      inr(doc.farmerPendingAmount),
      doc.recordStatus,
    ];
  }
  if (type === 'expenses') {
    return [
      EXPENSE_CATEGORIES[doc.category]?.label || doc.category,
      doc.machine?.name || '—',
      fmtDateTime(doc.expenseDate),
      inr(doc.amount),
    ];
  }
  if (type === 'payments') {
    return [doc.farmer?.name || '—', doc.harvestRecord?.recordCode || '—', fmtDateTime(doc.paidAt), inr(doc.amount), doc.method];
  }
  return [
    doc.machine?.name || '—',
    inr(doc.netPayable),
    inr(doc.paidAmount),
    inr(doc.pendingAmount),
    doc.status,
  ];
}

export function RecordTable({ type, rows, showOwner, onEdit, onDelete }) {
  if (!rows.length) return <div className="empty-state small">No records of this type.</div>;
  return (
    <div className="table-wrap">
      <table className="farm-table">
        <thead>
          <tr>
            {HEADERS[type].map((h) => (
              <th key={h}>{h}</th>
            ))}
            {showOwner && <th>Admin</th>}
            <th className="text-end">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((doc) => (
            <tr key={doc._id}>
              {cellsFor(type, doc).map((cell, i) => (
                <td key={i} className={i === 0 ? 'fw-semibold' : ''}>
                  {cell}
                </td>
              ))}
              {showOwner && <td className="small muted">{doc.owner?.name || '—'}</td>}
              <td className="text-end">
                <div className="d-inline-flex gap-1">
                  {type !== 'settlements' && (
                    <button type="button" className="btn btn-outline-farm icon-action" title="Edit" onClick={() => onEdit(doc)}>
                      <i className="bi bi-pencil" />
                    </button>
                  )}
                  <button type="button" className="btn btn-danger-soft icon-action" title="Delete" onClick={() => onDelete(doc)}>
                    <i className="bi bi-trash3" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const num = (value) => String(Math.round((Number(value) || 0) * 100) / 100);

function initialForm(type, doc) {
  if (type === 'farmers') {
    return { name: doc.name || '', phone: doc.phone || '', village: doc.village || '', isArchived: Boolean(doc.isArchived) };
  }
  if (type === 'machines') {
    return {
      name: doc.name || '',
      ownership: doc.ownership || 'AGENCY',
      registrationNumber: doc.registrationNumber || '',
      type: doc.type || '',
      ownerName: doc.ownerName || '',
      ownerPhone: doc.ownerPhone || '',
      pricingType: doc.pricingType || 'PER_ACRE',
      rate: num(doc.rate),
      status: doc.status || 'AVAILABLE',
      notes: doc.notes || '',
      isArchived: Boolean(doc.isArchived),
    };
  }
  if (type === 'harvestRecords') {
    return {
      harvestDate: toInputDateTime(doc.harvestDate),
      acres: num(doc.acres),
      farmerRate: num(doc.farmerRate),
      machineRate: num(doc.machineRate),
      remarks: doc.remarks || '',
      recordStatus: doc.recordStatus || 'OPEN',
    };
  }
  if (type === 'expenses') {
    return {
      machineId: doc.machine?._id || doc.machine || '',
      category: doc.category || 'DIESEL',
      amount: num(doc.amount),
      expenseDate: toInputDateTime(doc.expenseDate) || nowStr(),
      description: doc.description || '',
      isArchived: Boolean(doc.isArchived),
    };
  }
  return {
    amount: num(doc.amount),
    method: doc.method || 'CASH',
    paidAt: toInputDateTime(doc.paidAt) || nowStr(),
    referenceNote: doc.referenceNote || '',
  };
}

function payloadFor(type, form) {
  if (type === 'farmers') return { ...form };
  if (type === 'machines') return { ...form, rate: Number(form.rate) };
  if (type === 'harvestRecords') {
    return {
      harvestDate: form.harvestDate,
      acres: Number(form.acres),
      farmerRate: Number(form.farmerRate),
      machineRate: Number(form.machineRate),
      remarks: form.remarks,
      recordStatus: form.recordStatus,
    };
  }
  if (type === 'expenses') {
    return {
      machineId: form.machineId,
      category: form.category,
      amount: Number(form.amount),
      expenseDate: form.expenseDate,
      description: form.description,
      isArchived: form.isArchived,
    };
  }
  return {
    amount: Number(form.amount),
    method: form.method,
    paidAt: form.paidAt,
    referenceNote: form.referenceNote,
  };
}

export function EditRecordModal({ type, record, machines = [], onClose, onSaved }) {
  const [form, setForm] = useState(() => initialForm(type, record));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const save = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api.patch(`/superadmin/data/${type}/${record._id}`, payloadFor(type, form));
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={`Edit ${SA_TYPES.find((t) => t.key === type)?.label || 'record'}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-farm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="sa-edit-form" className="btn btn-farm" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      <ErrorAlert error={error ? { message: error } : null} />
      <form id="sa-edit-form" onSubmit={save} noValidate>
        {type === 'farmers' && (
          <>
            <div className="mb-3">
              <label className="form-label">Name</label>
              <input className="form-control" value={form.name} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div className="mb-3">
              <label className="form-label">Phone</label>
              <input className="form-control" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
            </div>
            <div className="mb-3">
              <label className="form-label">Village</label>
              <input className="form-control" value={form.village} onChange={(e) => set({ village: e.target.value })} />
            </div>
            <div className="form-check">
              <input
                id="sa-archived"
                type="checkbox"
                className="form-check-input"
                checked={form.isArchived}
                onChange={(e) => set({ isArchived: e.target.checked })}
              />
              <label className="form-check-label" htmlFor="sa-archived">
                Archived
              </label>
            </div>
          </>
        )}

        {type === 'machines' && (
          <>
            <div className="mb-3">
              <label className="form-label">Machine name</label>
              <input className="form-control" value={form.name} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label">Ownership</label>
                <select className="form-select" value={form.ownership} onChange={(e) => set({ ownership: e.target.value })}>
                  <option value="AGENCY">Agency owned</option>
                  <option value="RENTED">Rented</option>
                </select>
              </div>
              <div className="col-6">
                <label className="form-label">Status</label>
                <select className="form-select" value={form.status} onChange={(e) => set({ status: e.target.value })}>
                  <option value="AVAILABLE">Available</option>
                  <option value="IN_USE">In use</option>
                  <option value="MAINTENANCE">Maintenance</option>
                </select>
              </div>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label">Pricing</label>
                <select className="form-select" value={form.pricingType} onChange={(e) => set({ pricingType: e.target.value })}>
                  <option value="PER_ACRE">Per acre</option>
                  <option value="PER_DAY">Per day</option>
                  <option value="FIXED">Fixed</option>
                </select>
              </div>
              <div className="col-6">
                <label className="form-label">Rate (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="form-control"
                  value={form.rate}
                  onChange={(e) => set({ rate: e.target.value })}
                />
              </div>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label">Owner name</label>
                <input className="form-control" value={form.ownerName} onChange={(e) => set({ ownerName: e.target.value })} />
              </div>
              <div className="col-6">
                <label className="form-label">Owner phone</label>
                <input className="form-control" value={form.ownerPhone} onChange={(e) => set({ ownerPhone: e.target.value })} />
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label">Registration number</label>
              <input
                className="form-control"
                value={form.registrationNumber}
                onChange={(e) => set({ registrationNumber: e.target.value })}
              />
            </div>
            <div className="mb-3">
              <label className="form-label">Notes</label>
              <input className="form-control" value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
            </div>
            <div className="form-check">
              <input
                id="sa-machine-archived"
                type="checkbox"
                className="form-check-input"
                checked={form.isArchived}
                onChange={(e) => set({ isArchived: e.target.checked })}
              />
              <label className="form-check-label" htmlFor="sa-machine-archived">
                Archived
              </label>
            </div>
          </>
        )}

        {type === 'harvestRecords' && (
          <>
            <div className="farm-alert farm-alert-info mb-3">
              <i className="bi bi-info-circle-fill" />
              <div>
                {record.farmer?.name || 'Farmer'} · {record.machine?.name || 'Machine'} · {record.recordCode}
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label">Harvest date and time (IST)</label>
              <input
                type="datetime-local"
                className="form-control"
                value={form.harvestDate}
                onChange={(e) => set({ harvestDate: e.target.value })}
              />
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label">Acres</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="form-control"
                  value={form.acres}
                  onChange={(e) => set({ acres: e.target.value })}
                />
              </div>
              <div className="col-6">
                <label className="form-label">Farmer rate (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="form-control"
                  value={form.farmerRate}
                  onChange={(e) => set({ farmerRate: e.target.value })}
                />
              </div>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label">Machine rate (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="form-control"
                  value={form.machineRate}
                  onChange={(e) => set({ machineRate: e.target.value })}
                />
              </div>
              <div className="col-6">
                <label className="form-label">Status</label>
                <select className="form-select" value={form.recordStatus} onChange={(e) => set({ recordStatus: e.target.value })}>
                  <option value="OPEN">Open</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </div>
            </div>
            <div>
              <label className="form-label">Remarks</label>
              <textarea className="form-control" rows="2" value={form.remarks} onChange={(e) => set({ remarks: e.target.value })} />
            </div>
            <div className="form-hint">Totals, farmer balance and settlement update after you save.</div>
          </>
        )}

        {type === 'expenses' && (
          <>
            <div className="mb-3">
              <label className="form-label">Machine</label>
              <select className="form-select" value={form.machineId} onChange={(e) => set({ machineId: e.target.value })}>
                <option value="">Choose machine</option>
                {machines.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label">Category</label>
                <select className="form-select" value={form.category} onChange={(e) => set({ category: e.target.value })}>
                  {Object.entries(EXPENSE_CATEGORIES).map(([value, meta]) => (
                    <option key={value} value={value}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-6">
                <label className="form-label">Amount (₹)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="form-control"
                  value={form.amount}
                  onChange={(e) => set({ amount: e.target.value })}
                />
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label">Expense date and time (IST)</label>
              <input
                type="datetime-local"
                className="form-control"
                value={form.expenseDate}
                onChange={(e) => set({ expenseDate: e.target.value })}
              />
            </div>
            <div className="mb-3">
              <label className="form-label">Description</label>
              <textarea className="form-control" rows="2" value={form.description} onChange={(e) => set({ description: e.target.value })} />
            </div>
            <div className="form-check">
              <input
                id="sa-expense-archived"
                type="checkbox"
                className="form-check-input"
                checked={form.isArchived}
                onChange={(e) => set({ isArchived: e.target.checked })}
              />
              <label className="form-check-label" htmlFor="sa-expense-archived">
                Archived
              </label>
            </div>
          </>
        )}

        {type === 'payments' && (
          <>
            <div className="farm-alert farm-alert-info mb-3">
              <i className="bi bi-info-circle-fill" />
              <div>
                {record.farmer?.name || 'Farmer'} · record {record.harvestRecord?.recordCode || '—'}
              </div>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label">Amount (₹)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="form-control"
                  value={form.amount}
                  onChange={(e) => set({ amount: e.target.value })}
                />
              </div>
              <div className="col-6">
                <label className="form-label">Method</label>
                <select className="form-select" value={form.method} onChange={(e) => set({ method: e.target.value })}>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label">Paid on (IST)</label>
              <input
                type="datetime-local"
                className="form-control"
                value={form.paidAt}
                onChange={(e) => set({ paidAt: e.target.value })}
              />
            </div>
            <div>
              <label className="form-label">Note</label>
              <input className="form-control" value={form.referenceNote} onChange={(e) => set({ referenceNote: e.target.value })} />
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}

export function DeleteRecordModal({ type, record, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsForce, setNeedsForce] = useState(false);
  const [force, setForce] = useState(false);

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await api.delete(`/superadmin/data/${type}/${record._id}${force ? '?force=true' : ''}`);
      onDeleted();
    } catch (err) {
      if (err.status === 409) setNeedsForce(true);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title="Delete record permanently"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-farm" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger-soft" onClick={remove} disabled={busy}>
            {busy ? 'Deleting…' : force ? 'Delete with data' : 'Delete'}
          </button>
        </>
      }
    >
      <p>
        This removes the record from the database. It cannot be undone. Payments, balances and settlements update after the
        delete.
      </p>
      <ErrorAlert error={error ? { message: error } : null} />
      {needsForce && (
        <div className="form-check">
          <input
            id="sa-force"
            type="checkbox"
            className="form-check-input"
            checked={force}
            onChange={(e) => setForce(e.target.checked)}
          />
          <label className="form-check-label" htmlFor="sa-force">
            Yes, also delete all related records
          </label>
        </div>
      )}
    </Modal>
  );
}
