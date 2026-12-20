import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorAlert, Loading, SuccessAlert } from '../components/Common.jsx';
import { DeleteRecordModal, EditRecordModal, SA_TYPES, RecordTable } from '../components/SuperAdminData.jsx';

export default function SuperAdminData() {
  const [type, setType] = useState('harvestRecords');
  const [owner, setOwner] = useState('');
  const [q, setQ] = useState('');
  const [users, setUsers] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');

  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [machines, setMachines] = useState([]);

  useEffect(() => {
    api
      .get('/superadmin/users')
      .then(setUsers)
      .catch(() => setUsers([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await api.get('/superadmin/data', { type, owner, q }));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [type, owner, q]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  const openEdit = async (doc) => {
    if (type === 'expenses') {
      const ownerId = doc.owner?._id || doc.owner;
      try {
        setMachines(await api.get(`/superadmin/users/${ownerId}/data`, { type: 'machines' }));
      } catch {
        setMachines([]);
      }
    }
    setEditTarget(doc);
  };

  return (
    <>
      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      <ErrorAlert error={error} onRetry={load} />

      <div className="page-head">
        <div className="page-note">Find one record across all admins. Edit or hard delete it.</div>
      </div>

      <div className="filter-bar mb-3">
        <select className="form-select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Data type">
          {SA_TYPES.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
        <select className="form-select" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Admin">
          <option value="">All admins</option>
          {users.map((u) => (
            <option key={u._id} value={u._id}>
              {u.name}
            </option>
          ))}
        </select>
        <input
          className="form-control flex-grow-1"
          placeholder="Search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search records"
        />
      </div>

      {loading && rows.length === 0 ? (
        <Loading label="Loading records…" />
      ) : (
        <div className="farm-card p-2" style={{ opacity: loading ? 0.6 : 1 }}>
          <RecordTable type={type} rows={rows} showOwner onEdit={openEdit} onDelete={setDeleteTarget} />
        </div>
      )}

      {editTarget && (
        <EditRecordModal
          type={type}
          record={editTarget}
          machines={machines}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            setEditTarget(null);
            setSuccess('Record updated.');
            load();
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
            setSuccess('Record deleted.');
            load();
          }}
        />
      )}
    </>
  );
}
