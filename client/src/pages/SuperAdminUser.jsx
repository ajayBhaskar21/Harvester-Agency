import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, Modal, SuccessAlert } from '../components/Common.jsx';
import { DeleteRecordModal, EditRecordModal, SA_TYPES, RecordTable } from '../components/SuperAdminData.jsx';

export default function SuperAdminUser() {
  const { id } = useParams();
  const [profile, setProfile] = useState(null);
  const [dataError, setDataError] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const [type, setType] = useState('harvestRecords');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState(null);
  const [success, setSuccess] = useState('');

  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [machines, setMachines] = useState([]);

  const [purgeOpen, setPurgeOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoadingProfile(true);
    setDataError(null);
    try {
      const overview = await api.get('/superadmin/overview');
      setProfile(overview.users.find((u) => String(u._id) === String(id)) || null);
    } catch (err) {
      setDataError(err);
    } finally {
      setLoadingProfile(false);
    }
  }, [id]);

  const load = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      setRows(await api.get(`/superadmin/users/${id}/data`, { type }));
    } catch (err) {
      setListError(err);
    } finally {
      setLoading(false);
    }
  }, [id, type]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api
      .get(`/superadmin/users/${id}/data`, { type: 'machines' })
      .then(setMachines)
      .catch(() => setMachines([]));
  }, [id]);

  const afterChange = (message) => {
    setSuccess(message);
    load();
    loadProfile();
  };

  const purgeData = async () => {
    setPurgeOpen(false);
    try {
      await api.post(`/superadmin/users/${id}/purge`);
      setSuccess('All data of this admin deleted.');
      load();
      loadProfile();
    } catch (err) {
      setListError(err);
    }
  };

  if (loadingProfile) return <Loading label="Loading admin…" />;
  if (!profile) {
    return (
      <div className="farm-card">
        <ErrorAlert error={dataError} />
        <EmptyState icon="bi-person-x" title="Admin not found">
          <Link to="/superadmin">Back to users</Link>
        </EmptyState>
      </div>
    );
  }

  return (
    <>
      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      <ErrorAlert error={dataError} onRetry={loadProfile} />

      <Link to="/superadmin" className="back-link">
        <i className="bi bi-arrow-left" /> All users
      </Link>

      <div className="farm-card mb-3">
        <div className="card-body">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <div>
              <h3 className="mb-1">
                {profile.name} <span className="pill pill-muted">{profile.role}</span>
              </h3>
              <div className="small muted">{profile.phone}</div>
            </div>
            <button type="button" className="btn btn-danger-soft btn-sm ms-auto" onClick={() => setPurgeOpen(true)}>
              <i className="bi bi-trash3" /> Delete all data
            </button>
          </div>
          <div className="stat-strip mt-3">
            <div className="stat-tile">
              <div className="label">Farmers</div>
              <div className="value">{profile.counts.farmers}</div>
            </div>
            <div className="stat-tile">
              <div className="label">Machines</div>
              <div className="value">{profile.counts.machines}</div>
            </div>
            <div className="stat-tile">
              <div className="label">Records</div>
              <div className="value">{profile.counts.harvestRecords}</div>
            </div>
            <div className="stat-tile">
              <div className="label">Expenses</div>
              <div className="value">{profile.counts.expenses}</div>
            </div>
            <div className="stat-tile">
              <div className="label">Payments</div>
              <div className="value">{profile.counts.payments}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="sa-tabbar mb-3">
        {SA_TYPES.map((t) => (
          <button key={t.key} type="button" className={`sa-tab ${type === t.key ? 'active' : ''}`} onClick={() => setType(t.key)}>
            <i className={`bi ${t.icon}`} /> {t.label}
          </button>
        ))}
      </div>

      <ErrorAlert error={listError} onRetry={load} />

      {loading && rows.length === 0 ? (
        <Loading label="Loading records…" />
      ) : (
        <div className="farm-card p-2">
          <RecordTable
            type={type}
            rows={rows}
            onEdit={setEditTarget}
            onDelete={setDeleteTarget}
          />
        </div>
      )}

      {editTarget && (
        <EditRecordModal
          type={type}
          record={editTarget}
          machines={machines}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            const label = SA_TYPES.find((t) => t.key === type)?.label || 'Record';
            setEditTarget(null);
            afterChange(`${label} updated.`);
          }}
        />
      )}

      {deleteTarget && (
        <DeleteRecordModal
          type={type}
          record={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={() => {
            setDeleteTarget(null);
            afterChange('Record deleted.');
          }}
        />
      )}

      <Modal
        open={purgeOpen}
        title="Delete all data of this admin"
        onClose={() => setPurgeOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setPurgeOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger-soft" onClick={purgeData}>
              Delete all data
            </button>
          </>
        }
      >
        <p className="mb-0">
          This deletes every farmer, machine, harvest record, expense, payment and settlement of <strong>{profile.name}</strong>.
          The account stays. This cannot be undone.
        </p>
      </Modal>
    </>
  );
}
