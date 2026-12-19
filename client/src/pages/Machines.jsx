import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, StatusPill, SuccessAlert } from '../components/Common.jsx';
import { MACHINE_STATUS, OWNERSHIP, PRICING_TYPES, fmtDateTime, inr, rateText } from '../utils.js';

const emptyForm = {
  name: '',
  registrationNumber: '',
  type: '',
  ownership: 'RENTED',
  ownerName: '',
  ownerPhone: '',
  pricingType: 'PER_ACRE',
  rate: '',
  status: 'AVAILABLE',
  notes: '',
};

export default function Machines() {
  const [machines, setMachines] = useState([]);
  const [summaries, setSummaries] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.get('/machines', { search, archived: archived ? 'true' : 'false' });
      setMachines(list);
      const entries = await Promise.all(
        list.map(async (m) => {
          try {
            return [m._id, await api.get(`/machines/${m._id}/summary`)];
          } catch {
            return [m._id, null];
          }
        })
      );
      setSummaries(Object.fromEntries(entries));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [search, archived]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openAdd = () => {
    setForm(emptyForm);
    setFormError('');
    setModal({ mode: 'add' });
  };

  const openEdit = (m) => {
    setForm({
      name: m.name || '',
      registrationNumber: m.registrationNumber || '',
      type: m.type || '',
      ownership: m.ownership || 'RENTED',
      ownerName: m.ownerName || '',
      ownerPhone: m.ownerPhone || '',
      pricingType: m.pricingType || 'PER_ACRE',
      rate: m.rate ?? '',
      status: m.status || 'AVAILABLE',
      notes: m.notes || '',
    });
    setFormError('');
    setModal({ mode: 'edit', machine: m });
  };

  const save = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim()) return setFormError('Machine name is required.');
    if (form.ownership === 'RENTED' && (!form.ownerName.trim() || !form.ownerPhone.trim())) {
      return setFormError('Owner name and phone are required for a rented machine.');
    }
    if (form.ownership === 'RENTED' && (form.rate === '' || Number(form.rate) < 0)) {
      return setFormError('Enter a valid rate (0 or more).');
    }
    const payload = {
      ...form,
      rate: form.ownership === 'AGENCY' ? 0 : Number(form.rate),
      pricingType: form.ownership === 'AGENCY' ? 'FIXED' : form.pricingType,
    };
    setSaving(true);
    try {
      if (modal.mode === 'add') {
        await api.post('/machines', payload);
        setSuccess('Machine added.');
      } else {
        await api.put(`/machines/${modal.machine._id}`, payload);
        setSuccess('Machine updated.');
      }
      setModal(null);
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (machine, status) => {
    try {
      await api.patch(`/machines/${machine._id}/status`, { status });
      setSuccess(`${machine.name} marked as ${MACHINE_STATUS[status].label}.`);
      load();
    } catch (err) {
      setError(err);
    }
  };

  const confirmArchive = async () => {
    const m = archiveTarget;
    setArchiveTarget(null);
    try {
      if (m.isArchived) {
        await api.put(`/machines/${m._id}`, { isArchived: false });
        setSuccess(`${m.name} restored.`);
      } else {
        await api.delete(`/machines/${m._id}`);
        setSuccess(`${m.name} archived. History is kept.`);
      }
      load();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <>
      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      <ErrorAlert error={error} onRetry={load} />

      <div className="page-head">
        <div className="segmented">
          <button type="button" className={!archived ? 'active' : ''} onClick={() => setArchived(false)}>
            Active
          </button>
          <button type="button" className={archived ? 'active' : ''} onClick={() => setArchived(true)}>
            Archived
          </button>
        </div>
        <button type="button" className="btn btn-farm btn-sm" onClick={openAdd}>
          <i className="bi bi-plus-lg" /> Add Machine
        </button>
      </div>

      <div className="search-row">
        <div className="input-group">
          <span className="input-group-text">
            <i className="bi bi-search" />
          </span>
          <input
            className="form-control"
            placeholder="Search machine or owner"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search machines"
          />
        </div>
      </div>

      {loading && machines.length === 0 ? (
        <Loading label="Loading machines…" />
      ) : machines.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-truck" title={archived ? 'No archived machines' : 'No machines yet'}>
            {archived ? 'Archived machines appear here.' : 'Add your first harvester to start recording jobs.'}
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack" style={{ opacity: loading ? 0.6 : 1 }}>
          {machines.map((m) => {
            const s = summaries[m._id];
            const isRented = m.ownership === 'RENTED';
            return (
              <div className="farm-card" key={m._id}>
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-start gap-2">
                    <div className="d-flex gap-2 align-items-start min-w-0">
                      <div className={`kpi-icon ${isRented ? 'kpi-wheat' : 'kpi-green'}`}>
                        <i className={`bi ${isRented ? 'bi-key-fill' : 'bi-house-door-fill'}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="list-title">{m.name}</div>
                        <div className="list-sub">{m.registrationNumber || m.type || 'Harvester'}</div>
                      </div>
                    </div>
                    <StatusPill map={MACHINE_STATUS} value={m.status} />
                  </div>

                  <div className="d-flex gap-2 flex-wrap mt-2">
                    <StatusPill map={OWNERSHIP} value={m.ownership} />
                    {isRented && <span className="pill pill-muted">{rateText(m.pricingType, m.rate)}</span>}
                    {m.isArchived && <span className="pill pill-muted">Archived</span>}
                  </div>

                  {isRented ? (
                    <>
                      <div className="small mt-2">
                        <span className="muted">Owner:</span> <strong>{m.ownerName || '—'}</strong>
                        {m.ownerPhone && (
                          <a href={`tel:${m.ownerPhone}`} className="link-quiet ms-2">
                            <i className="bi bi-telephone" /> {m.ownerPhone}
                          </a>
                        )}
                      </div>
                      {s && (
                        <div className="calc-box mt-2">
                          <div className="calc-row">
                            <span className="muted">{s.jobs} jobs · {s.totalAcres} acres</span>
                            <span className="small muted">Gross {inr(s.grossMachineAmount)}</span>
                          </div>
                          <div className="calc-row">
                            <span className="muted">Less: expenses</span>
                            <span className="money money-danger">− {inr(s.deductedExpenses)}</span>
                          </div>
                          <div className="calc-row">
                            <span className="fw-semibold">Net payable</span>
                            <span className="money">{inr(s.netPayable)}</span>
                          </div>
                          <div className="calc-row">
                            <span className="muted">Paid to owner</span>
                            <span className="money money-success">{inr(s.paidAmount)}</span>
                          </div>
                          <div className="calc-row total">
                            <span>Pending to owner</span>
                            <span className={s.pendingAmount > 0 ? 'money-danger' : 'money-success'}>{inr(s.pendingAmount)}</span>
                          </div>
                          {s.netPayable > 0 && s.settlementId && (
                            <Link to={`/machine-settlements/${s.settlementId}`} className="btn btn-outline-farm btn-sm w-100 mt-2">
                              <i className="bi bi-wallet2" /> Open Settlement
                            </Link>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="small muted mt-2">Agency-owned · no owner payout.</div>
                      {s && (
                        <div className="calc-box mt-2">
                          <div className="calc-row">
                            <span className="muted">{s.jobs} jobs · {s.totalAcres} acres</span>
                            <span className="small muted">Billing {inr(s.farmerBilled)}</span>
                          </div>
                          <div className="calc-row">
                            <span className="muted">Agency expenses</span>
                            <span className="money money-danger">− {inr(s.agencyExpenses)}</span>
                          </div>
                          <div className="calc-row total">
                            <span>Net contribution</span>
                            <span className="money-success">{inr(s.farmerBilled - s.agencyExpenses)}</span>
                          </div>
                          <div className="small muted mt-1">Last job: {fmtDateTime(s.lastHarvestDate)}</div>
                        </div>
                      )}
                    </>
                  )}

                  {m.notes && <div className="small muted mt-2">{m.notes}</div>}

                  <div className="d-flex gap-2 align-items-center mt-3">
                    <select
                      className="form-select form-select-sm"
                      style={{ width: 'auto', maxWidth: 150 }}
                      value={m.status}
                      onChange={(e) => changeStatus(m, e.target.value)}
                      title="Change availability"
                      disabled={m.isArchived}
                      aria-label="Availability"
                    >
                      {Object.entries(MACHINE_STATUS).map(([val, meta]) => (
                        <option key={val} value={val}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                    <div className="ms-auto d-flex gap-1">
                      <button type="button" className="btn btn-outline-farm icon-action" onClick={() => openEdit(m)} aria-label="Edit machine">
                        <i className="bi bi-pencil" />
                      </button>
                      <button
                        type="button"
                        className={`btn icon-action ${m.isArchived ? 'btn-farm' : 'btn-danger-soft'}`}
                        onClick={() => setArchiveTarget(m)}
                        aria-label={m.isArchived ? 'Restore machine' : 'Archive machine'}
                      >
                        <i className={`bi ${m.isArchived ? 'bi-arrow-counterclockwise' : 'bi-archive'}`} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(modal)}
        title={modal?.mode === 'edit' ? 'Edit Machine' : 'Add Machine'}
        onClose={() => setModal(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button type="submit" form="machine-form" className="btn btn-farm" disabled={saving}>
              {saving ? 'Saving…' : modal?.mode === 'edit' ? 'Save Changes' : 'Add Machine'}
            </button>
          </>
        }
      >
        <ErrorAlert error={formError ? { message: formError } : null} />
        <form id="machine-form" onSubmit={save} noValidate>
          <div className="mb-3">
            <label className="form-label">Machine Name *</label>
            <input className="form-control" placeholder="e.g., Soybean King 02" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </div>
          <div className="row g-2 mb-3">
            <div className="col-6">
              <label className="form-label">Ownership *</label>
              <select className="form-select" value={form.ownership} onChange={(e) => setForm({ ...form, ownership: e.target.value })}>
                <option value="RENTED">Rented</option>
                <option value="AGENCY">Agency Owned</option>
              </select>
            </div>
            <div className="col-6">
              <label className="form-label">Availability</label>
              <select className="form-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {Object.entries(MACHINE_STATUS).map(([val, meta]) => (
                  <option key={val} value={val}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="row g-2 mb-3">
            <div className="col-6">
              <label className="form-label">Registration No.</label>
              <input
                className="form-control"
                placeholder="MH-12-HV-2002"
                value={form.registrationNumber}
                onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
              />
            </div>
            <div className="col-6">
              <label className="form-label">Type / Model</label>
              <input className="form-control" placeholder="Combine Harvester" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} />
            </div>
          </div>

          {form.ownership === 'RENTED' && (
            <>
              <div className="row g-2 mb-3">
                <div className="col-6">
                  <label className="form-label">Owner Name *</label>
                  <input className="form-control" placeholder="Owner name" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
                </div>
                <div className="col-6">
                  <label className="form-label">Owner Phone *</label>
                  <input
                    className="form-control"
                    placeholder="10-digit mobile"
                    value={form.ownerPhone}
                    onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
                    inputMode="numeric"
                  />
                </div>
              </div>
              <div className="row g-2 mb-3">
                <div className="col-6">
                  <label className="form-label">Pricing Type</label>
                  <select className="form-select" value={form.pricingType} onChange={(e) => setForm({ ...form, pricingType: e.target.value })}>
                    {Object.entries(PRICING_TYPES).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6">
                  <label className="form-label">Owner Rate (₹) *</label>
                  <div className="input-group">
                    <span className="input-group-text">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      className="form-control"
                      placeholder="e.g., 1500"
                      value={form.rate}
                      onChange={(e) => setForm({ ...form, rate: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {form.ownership === 'AGENCY' && (
            <div className="farm-alert farm-alert-info mb-3">
              <i className="bi bi-info-circle-fill" />
              <div className="small">Agency-owned machines have no owner payout. Expenses are agency costs.</div>
            </div>
          )}

          <div>
            <label className="form-label">Notes</label>
            <textarea className="form-control" rows="2" placeholder="Optional notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(archiveTarget)}
        title={archiveTarget?.isArchived ? 'Restore Machine' : 'Archive Machine'}
        onClose={() => setArchiveTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setArchiveTarget(null)}>
              Cancel
            </button>
            <button type="button" className={`btn ${archiveTarget?.isArchived ? 'btn-farm' : 'btn-danger-soft'}`} onClick={confirmArchive}>
              {archiveTarget?.isArchived ? 'Restore' : 'Archive'}
            </button>
          </>
        }
      >
        <p className="mb-0">
          {archiveTarget?.isArchived
            ? `Restore ${archiveTarget?.name} to the active list?`
            : `Archive ${archiveTarget?.name}? Existing records, expenses and settlements are kept.`}
        </p>
      </Modal>
    </>
  );
}
