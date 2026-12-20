import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { ErrorAlert } from '../components/Common.jsx';

export default function SuperAdminLogin() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!phone.trim() || !password) {
      setError('Enter your phone number and password.');
      return;
    }
    setBusy(true);
    try {
      const user = await login(phone.trim(), password, 'superadmin');
      if (user.role !== 'SUPERADMIN') {
        setError('This account is not a super admin.');
        return;
      }
      navigate('/superadmin', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-box">
        <div className="login-brand">
          <div className="brand-badge">
            <i className="bi bi-shield-lock-fill" />
          </div>
          <h1>Super Admin</h1>
          <p>Manage admins and all agency data.</p>
        </div>

        <div className="farm-card login-card">
          <h2>Super admin login</h2>
          <p className="muted small mb-3">Use the phone number and password of the super admin account.</p>

          <ErrorAlert error={error ? { message: error } : null} />

          <form onSubmit={submit} noValidate>
            <div className="mb-3">
              <label className="form-label" htmlFor="sa-phone">
                Phone Number
              </label>
              <div className="input-group">
                <span className="input-group-text">+91</span>
                <input
                  id="sa-phone"
                  type="tel"
                  inputMode="numeric"
                  className="form-control"
                  placeholder="9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </div>
            <div className="mb-4">
              <label className="form-label" htmlFor="sa-password">
                Password
              </label>
              <div className="input-group">
                <input
                  id="sa-password"
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="input-group-text"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} />
                </button>
              </div>
            </div>
            <button type="submit" className="btn btn-farm w-100" disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner-border spinner-border-sm me-1" /> Logging in…
                </>
              ) : (
                <>
                  <i className="bi bi-shield-lock-fill" /> Login as Super Admin
                </>
              )}
            </button>
          </form>

          <div className="text-center mt-3">
            <Link to="/login" className="small">
              Back to agency login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
