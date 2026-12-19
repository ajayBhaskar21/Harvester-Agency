import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, StatusPill, SuccessAlert } from '../components/Common.jsx';
import { PAYMENT_STATUS, digitsOnly, fmtDateTime, inr, initials, uploadDescription, waLink } from '../utils.js';

export default function FarmerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', village: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.get(`/farmers/${id}`));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const openEdit = () => {
    setForm({ name: data.farmer.name || '', phone: data.farmer.phone || '', village: data.farmer.village || '' });
    setFormError('');
    setEditOpen(true);
  };

  const save = async (e) => {
    e.preventDefault();
    if (digitsOnly(form.phone).length < 10) {
      setFormError('Enter a valid phone number (at least 10 digits).');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await api.put(`/farmers/${id}`, form);
      setEditOpen(false);
      setSuccess('Farmer updated.');
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async () => {
    setArchiveOpen(false);
    try {
      if (data.farmer.isArchived) {
        await api.put(`/farmers/${id}`, { isArchived: false });
        setSuccess('Farmer restored.');
      } else {
        await api.delete(`/farmers/${id}`);
        setSuccess('Farmer archived. Records are kept.');
      }
      load();
    } catch (err) {
      setError(err);
    }
  };

  if (loading && !data) return <Loading label="Loading farmer…" />;
  if (error && !data) {
    return (
      <>
        <ErrorAlert error={error} onRetry={load} />
        <button type="button" className="btn btn-outline-farm" onClick={() => navigate('/farmers')}>
          <i className="bi bi-arrow-left" /> Back to Farmers
        </button>
      </>
    );
  }

  const { farmer, harvestHistory, payments } = data;

  return (
    <>
      <Link to="/farmers" className="back-link">
        <i className="bi bi-arrow-left" /> Farmers
      </Link>

      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      {error && <ErrorAlert error={error} onRetry={load} />}
      {farmer.isArchived && (
        <div className="farm-alert farm-alert-warn mb-3">
          <i className="bi bi-archive-fill" />
          <div>This farmer is archived. Restore the farmer to add new records.</div>
        </div>
      )}

      <div className="farm-card mb-3">
        <div className="card-body">
          <div className="d-flex align-items-start gap-3">
            <div className="list-avatar" style={{ width: 48, height: 48, fontSize: '1rem' }}>
              {initials(farmer.name)}
            </div>
            <div className="flex-grow-1 min-w-0">
              <div className="list-title" style={{ fontSize: '1.1rem', whiteSpace: 'normal' }}>
                {farmer.name || 'Farmer'}
              </div>
              <div className="list-sub" style={{ whiteSpace: 'normal' }}>
                {farmer.village ? `${farmer.village} · ` : ''}
                {farmer.phone}
              </div>
            </div>
            <button type="button" className="btn btn-outline-farm icon-action" onClick={openEdit} aria-label="Edit farmer">
              <i className="bi bi-pencil" />
            </button>
            <button
              type="button"
              className={`btn icon-action ${farmer.isArchived ? 'btn-farm' : 'btn-danger-soft'}`}
              onClick={() => setArchiveOpen(true)}
              aria-label={farmer.isArchived ? 'Restore farmer' : 'Archive farmer'}
            >
              <i className={`bi ${farmer.isArchived ? 'bi-arrow-counterclockwise' : 'bi-archive'}`} />
            </button>
          </div>

          <div className="d-flex gap-2 mt-3">
            <a href={`tel:${farmer.phone}`} className="btn btn-outline-farm btn-sm flex-fill">
              <i className="bi bi-telephone" /> Call
            </a>
            <a href={waLink(farmer.phone)} target="_blank" rel="noreferrer" className="btn btn-wa btn-sm flex-fill">
              <i className="bi bi-whatsapp" /> WhatsApp
            </a>
            <Link to={`/harvest-records/new?farmerId=${farmer._id}`} className="btn btn-farm btn-sm flex-fill">
              <i className="bi bi-plus-lg" /> New Record
            </Link>
          </div>
        </div>
      </div>

      <div className="stat-strip cols-3 mb-4">
        <div className="stat-tile">
          <div className="label">Billed</div>
          <div className="value">{inr(farmer.totalBilled)}</div>
        </div>
        <div className="stat-tile good">
          <div className="label">Paid</div>
          <div className="value">{inr(farmer.totalPaid)}</div>
        </div>
        <div className={`stat-tile ${farmer.totalPending > 0 ? 'alert' : 'good'}`}>
          <div className="label">Pending</div>
          <div className="value">{inr(farmer.totalPending)}</div>
        </div>
      </div>

      <div className="section-head">
        <h2>Harvest History</h2>
        <span className="small muted">{harvestHistory.length} record(s)</span>
      </div>
      {harvestHistory.length === 0 ? (
        <div className="farm-card mb-4">
          <EmptyState icon="bi-journal-plus" title="No harvest records yet">
            <Link to={`/harvest-records/new?farmerId=${farmer._id}`}>Add the first record for this farmer</Link>
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack mb-4">
          {harvestHistory.map((r) => (
            <Link key={r._id} to={`/harvest-records/${r._id}`} className="list-card">
              <div className="list-avatar">{r.acres} ac</div>
              <div className="list-main">
                <div className="list-title">
                  #{r.recordCode} <span className="muted fw-normal">· {fmtDateTime(r.harvestDate)}</span>
                </div>
                <div className="list-sub">{r.machine?.name || 'Machine'}</div>
              </div>
              <div className="list-side">
                <div className={`list-amount ${r.farmerPendingAmount > 0 ? 'money-danger' : 'money-success'}`}>
                  {inr(r.farmerPendingAmount)}
                </div>
                <StatusPill map={PAYMENT_STATUS} value={r.paymentStatus} />
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="section-head">
        <h2>Payments</h2>
        <span className="small muted">{payments.length} payment(s)</span>
      </div>
      {payments.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-cash" title="No payments yet">
            Payments recorded on harvest records appear here.
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack">
          {payments.map((p) => (
            <div className="list-card" key={p._id}>
              <div className="list-avatar wheat">
                <i className="bi bi-cash-coin" />
              </div>
              <div className="list-main">
                <div className="list-title">
                  {p.harvestRecord ? `#${p.harvestRecord.recordCode}` : 'Payment'}{' '}
                  <span className="muted fw-normal">· {uploadDescription(p.method)}</span>
                </div>
                <div className="list-sub">
                  {fmtDateTime(p.paidAt)}
                  {p.referenceNote ? ` · ${p.referenceNote}` : ''}
                </div>
              </div>
              <div className="list-side">
                <div className="list-amount money-success">+{inr(p.amount)}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={editOpen}
        title="Edit Farmer"
        onClose={() => setEditOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setEditOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="farmer-edit-form" className="btn btn-farm" disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </>
        }
      >
        <ErrorAlert error={formError ? { message: formError } : null} />
        <form id="farmer-edit-form" onSubmit={save} noValidate>
          <div className="mb-3">
            <label className="form-label">Farmer Name</label>
            <input className="form-control" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="mb-3">
            <label className="form-label">Phone Number *</label>
            <div className="input-group">
              <span className="input-group-text">+91</span>
              <input className="form-control" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="numeric" />
            </div>
          </div>
          <div>
            <label className="form-label">Village</label>
            <input className="form-control" value={form.village} onChange={(e) => setForm({ ...form, village: e.target.value })} />
          </div>
        </form>
      </Modal>

      <Modal
        open={archiveOpen}
        title={farmer.isArchived ? 'Restore Farmer' : 'Archive Farmer'}
        onClose={() => setArchiveOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setArchiveOpen(false)}>
              Cancel
            </button>
            <button type="button" className={`btn ${farmer.isArchived ? 'btn-farm' : 'btn-danger-soft'}`} onClick={toggleArchive}>
              {farmer.isArchived ? 'Restore' : 'Archive'}
            </button>
          </>
        }
      >
        <p className="mb-0">
          {farmer.isArchived
            ? 'Restore this farmer to the active list?'
            : 'Archive this farmer? The farmer is hidden from new records. All history and payments stay.'}
        </p>
      </Modal>
    </>
  );
}
