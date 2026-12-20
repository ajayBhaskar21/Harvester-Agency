import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorAlert, KpiCard, Loading, Modal, SuccessAlert } from '../components/Common.jsx';
import { digitsOnly } from '../utils.js';

const emptyUser = { name: '', phone: '', password: '', role: 'ADMIN' };

function UserModal({ title, mode, form, setForm, error, saving, onClose, onSubmit }) {
  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-farm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="sa-user-form" className="btn btn-farm" disabled={saving}>
            {saving ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Create user'}
          </button>
        </>
      }
    >
      <ErrorAlert error={error ? { message: error } : null} />
      <form id="sa-user-form" onSubmit={onSubmit} noValidate>
        <div className="mb-3">
          <label className="form-label">Name</label>
          <input className="form-control" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
        </div>
        <div className="mb-3">
          <label className="form-label">Phone number</label>
          <div className="input-group">
            <span className="input-group-text">+91</span>
            <input
              className="form-control"
              inputMode="numeric"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
        </div>
        <div className="mb-3">
          <label className="form-label">{mode === 'edit' ? 'New password (leave empty to keep)' : 'Password'}</label>
          <input
            type="text"
            className="form-control"
            placeholder="At least 6 characters"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </div>
        <div>
          <label className="form-label">Role</label>
          <select className="form-select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="ADMIN">Admin (own agency data only)</option>
            <option value="SUPERADMIN">Super admin (all data)</option>
          </select>
        </div>
      </form>
    </Modal>
  );
}

export default function SuperAdminOverview() {
  const { user: me } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState(emptyUser);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [purge, setPurge] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.get('/superadmin/overview'));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setForm(emptyUser);
    setFormError('');
    setAddOpen(true);
  };

  const openEdit = (user) => {
    setForm({ name: user.name || '', phone: user.phone || '', password: '', role: user.role });
    setFormError('');
    setEditTarget(user);
  };

  const createUser = async (e) => {
    e.preventDefault();
    setFormError('');
    if (digitsOnly(form.phone).length < 10) return setFormError('Enter a valid phone number.');
    if (!form.name.trim()) return setFormError('Name is required.');
    if (form.password.length < 6) return setFormError('Password must be at least 6 characters.');
    setSaving(true);
    try {
      await api.post('/superadmin/users', form);
      setAddOpen(false);
      setSuccess('User created.');
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const updateUser = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = { name: form.name, phone: form.phone, role: form.role };
      if (form.password) payload.password = form.password;
      await api.patch(`/superadmin/users/${editTarget._id}`, payload);
      setEditTarget(null);
      setSuccess('User updated.');
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteUser = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await api.delete(`/superadmin/users/${target._id}${purge ? '?purge=true' : ''}`);
      setSuccess(purge ? 'User and all data deleted.' : 'User deleted.');
      setPurge(false);
      load();
    } catch (err) {
      setError(err);
    }
  };

  const totals = data?.totals;

  return (
    <>
      {success && <SuccessAlert onClose={() => setSuccess('')}>{success}</SuccessAlert>}
      <ErrorAlert error={error} onRetry={load} />

      <div className="page-head">
        <div className="page-note">Every admin, every record. Use this portal to fix data on a user request.</div>
        <button type="button" className="btn btn-farm btn-sm" onClick={openAdd}>
          <i className="bi bi-person-plus-fill" /> Add admin
        </button>
      </div>

      {loading && !data ? (
        <Loading label="Loading application data…" />
      ) : (
        <>
          <div className="row g-2 mb-3">
            <div className="col-6 col-md-3">
              <KpiCard tone="green" icon="bi-people-fill" label="Users" value={totals.users} note={`${totals.superAdmins} super admin`} />
            </div>
            <div className="col-6 col-md-3">
              <KpiCard tone="blue" icon="bi-journal-text" label="Harvest records" value={totals.harvestRecords} />
            </div>
            <div className="col-6 col-md-3">
              <KpiCard tone="wheat" icon="bi-cash-coin" label="Farmer dues" value={`₹${Number(totals.pending).toLocaleString('en-IN')}`} />
            </div>
            <div className="col-6 col-md-3">
              <KpiCard tone="red" icon="bi-truck" label="Machines" value={totals.machines} />
            </div>
          </div>

          <div className="stat-strip cols-3 mb-3">
            <div className="stat-tile">
              <div className="label">Farmers</div>
              <div className="value">{totals.farmers}</div>
            </div>
            <div className="stat-tile">
              <div className="label">Expenses</div>
              <div className="value">{totals.expenses}</div>
            </div>
            <div className="stat-tile">
              <div className="label">Owner payouts</div>
              <div className="value">{totals.settlements}</div>
            </div>
          </div>

          <div className="section-head">
            <h2>Admins</h2>
            <span className="small muted">{data.users.length} account(s)</span>
          </div>

          <div className="list-stack">
            {data.users.map((user) => (
              <div className="list-card" key={user._id}>
                <div className="list-avatar">{user.name.slice(0, 2).toUpperCase()}</div>
                <div className="list-main">
                  <div className="list-title">
                    {user.name}{' '}
                    <span className={`pill ${user.role === 'SUPERADMIN' ? 'pill-wheat' : 'pill-muted'}`}>{user.role}</span>
                    {String(user._id) === String(me?._id) && <span className="pill pill-green ms-1">You</span>}
                  </div>
                  <div className="list-sub">{user.phone}</div>
                  <div className="list-sub">
                    {user.counts.farmers} farmers · {user.counts.machines} machines · {user.counts.harvestRecords} records ·{' '}
                    {user.counts.expenses} expenses
                  </div>
                </div>
                <div className="d-flex gap-1">
                  <Link to={`/superadmin/users/${user._id}`} className="btn btn-outline-farm btn-sm">
                    Open
                  </Link>
                  <button type="button" className="btn btn-outline-farm icon-action" title="Edit user" onClick={() => openEdit(user)}>
                    <i className="bi bi-pencil" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft icon-action"
                    title="Delete user"
                    onClick={() => {
                      setPurge(false);
                      setDeleteTarget(user);
                    }}
                    disabled={String(user._id) === String(me?._id)}
                  >
                    <i className="bi bi-trash3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {addOpen && (
        <UserModal
          title="Add admin"
          mode="add"
          form={form}
          setForm={setForm}
          error={formError}
          saving={saving}
          onClose={() => setAddOpen(false)}
          onSubmit={createUser}
        />
      )}

      {editTarget && (
        <UserModal
          title={`Edit ${editTarget.name}`}
          mode="edit"
          form={form}
          setForm={setForm}
          error={formError}
          saving={saving}
          onClose={() => setEditTarget(null)}
          onSubmit={updateUser}
        />
      )}

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete user"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-farm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger-soft" onClick={deleteUser}>
              Delete user
            </button>
          </>
        }
      >
        <p>
          Delete <strong>{deleteTarget?.name}</strong> ({deleteTarget?.phone})? The account cannot log in again.
        </p>
        <div className="form-check">
          <input
            id="sa-purge"
            type="checkbox"
            className="form-check-input"
            checked={purge}
            onChange={(e) => setPurge(e.target.checked)}
          />
          <label className="form-check-label" htmlFor="sa-purge">
            Also delete all data of this admin (farmers, machines, records, expenses, payments, settlements)
          </label>
        </div>
        {!purge && <div className="form-hint">If the admin still has data, the server blocks the delete.</div>}
      </Modal>
    </>
  );
}
