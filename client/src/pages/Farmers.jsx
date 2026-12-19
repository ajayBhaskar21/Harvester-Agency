import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, SuccessAlert } from '../components/Common.jsx';
import { digitsOnly, inr, initials } from '../utils.js';

const emptyForm = { name: '', phone: '', village: '' };

export default function Farmers() {
  const [farmers, setFarmers] = useState([]);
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
      setFarmers(await api.get('/farmers', { search, archived: archived ? 'true' : 'false' }));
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

  const totals = useMemo(
    () =>
      farmers.reduce(
        (acc, f) => ({
          billed: acc.billed + (f.totalBilled || 0),
          paid: acc.paid + (f.totalPaid || 0),
          pending: acc.pending + (f.totalPending || 0),
        }),
        { billed: 0, paid: 0, pending: 0 }
      ),
    [farmers]
  );

  const openAdd = () => {
    setForm(emptyForm);
    setFormError('');
    setModal({ mode: 'add' });
  };

  const openEdit = (f) => {
    setForm({ name: f.name || '', phone: f.phone || '', village: f.village || '' });
    setFormError('');
    setModal({ mode: 'edit', farmer: f });
  };

  const save = async (e) => {
    e.preventDefault();
    setFormError('');
    if (digitsOnly(form.phone).length < 10) {
      setFormError('Enter a valid phone number (at least 10 digits).');
      return;
    }
    setSaving(true);
    try {
      if (modal.mode === 'add') {
        await api.post('/farmers', form);
        setSuccess('Farmer added.');
      } else {
        await api.put(`/farmers/${modal.farmer._id}`, form);
        setSuccess('Farmer updated.');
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
    const f = archiveTarget;
    setArchiveTarget(null);
    try {
      if (f.isArchived) {
        await api.put(`/farmers/${f._id}`, { isArchived: false });
        setSuccess(`${f.name || 'Farmer'} restored.`);
      } else {
        await api.delete(`/farmers/${f._id}`);
        setSuccess(`${f.name || 'Farmer'} archived. History is kept.`);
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
          <i className="bi bi-person-plus-fill" /> Add Farmer
        </button>
      </div>

      <div className="search-row">
        <div className="input-group">
          <span className="input-group-text">
            <i className="bi bi-search" />
          </span>
          <input
            className="form-control"
            placeholder="Search name, phone or village"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search farmers"
          />
        </div>
      </div>

      {!archived && farmers.length > 0 && (
        <div className="stat-strip cols-3 mb-3">
          <div className="stat-tile">
            <div className="label">Billed</div>
            <div className="value">{inr(totals.billed)}</div>
          </div>
          <div className="stat-tile good">
            <div className="label">Collected</div>
            <div className="value">{inr(totals.paid)}</div>
          </div>
          <div className="stat-tile alert">
            <div className="label">Pending</div>
            <div className="value">{inr(totals.pending)}</div>
          </div>
        </div>
      )}

      {loading && farmers.length === 0 ? (
        <Loading label="Loading farmers…" />
      ) : farmers.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-people" title={archived ? 'No archived farmers' : 'No farmers found'}>
            {archived ? 'Archived farmers appear here.' : 'Add a farmer or change the search.'}
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack" style={{ opacity: loading ? 0.6 : 1 }}>
          {farmers.map((f) => (
            <div className="list-card" key={f._id}>
              <div className={`list-avatar ${f.totalPending > 0 ? 'red' : ''}`}>{initials(f.name)}</div>
              <Link to={`/farmers/${f._id}`} className="list-main">
                <div className="list-title">{f.name || 'Farmer'}</div>
                <div className="list-sub">
                  {f.village ? `${f.village} · ` : ''}
                  {f.phone}
                </div>
              </Link>
              <div className="list-side">
                <div className={`list-amount ${f.totalPending > 0 ? 'money-danger' : 'money-success'}`}>{inr(f.totalPending)}</div>
                <div className="small muted">pending</div>
              </div>
              <button type="button" className="btn btn-outline-farm icon-action" title="Edit" onClick={() => openEdit(f)} aria-label="Edit farmer">
                <i className="bi bi-pencil" />
              </button>
              <button
                type="button"
                className={`btn icon-action ${f.isArchived ? 'btn-farm' : 'btn-danger-soft'}`}
                title={f.isArchived ? 'Restore' : 'Archive'}
                onClick={() => setArchiveTarget(f)}
                aria-label={f.isArchived ? 'Restore farmer' : 'Archive farmer'}
              >
                <i className={`bi ${f.isArchived ? 'bi-arrow-counterclockwise' : 'bi-archive'}`} />
              </button>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(modal)}
        title={modal?.mode === 'edit' ? 'Edit Farmer' : 'Add Farmer'}
        onClose={() => setModal(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button type="submit" form="farmer-form" className="btn btn-farm" disabled={saving}>
              {saving ? 'Saving…' : modal?.mode === 'edit' ? 'Save Changes' : 'Add Farmer'}
            </button>
          </>
        }
      >
        <ErrorAlert error={formError ? { message: formError } : null} />
        <form id="farmer-form" onSubmit={save} noValidate>
          <div className="mb-3">
            <label className="form-label">Farmer Name</label>
            <input
              className="form-control"
              placeholder="e.g., Ramesh Pawar"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoFocus
            />
          </div>
          <div className="mb-3">
            <label className="form-label">Phone Number *</label>
            <div className="input-group">
              <span className="input-group-text">+91</span>
              <input
                className="form-control"
                placeholder="10-digit mobile number"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                inputMode="numeric"
              />
            </div>
            <div className="form-hint">Used for WhatsApp reminders.</div>
          </div>
          <div>
            <label className="form-label">Village</label>
            <input
              className="form-control"
              placeholder="e.g., Shirur"
              value={form.village}
              onChange={(e) => setForm({ ...form, village: e.target.value })}
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(archiveTarget)}
        title={archiveTarget?.isArchived ? 'Restore Farmer' : 'Archive Farmer'}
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
            ? `Restore ${archiveTarget?.name || 'this farmer'} to the active list?`
            : `Archive ${archiveTarget?.name || 'this farmer'}? The farmer is hidden from new records. All history and payments stay.`}
        </p>
      </Modal>
    </>
  );
}
