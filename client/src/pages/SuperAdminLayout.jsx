import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function SuperAdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/superadmin/login', { replace: true });
  };

  return (
    <div className="sa-shell">
      <header className="sa-top">
        <div className="brand-badge sa-badge">
          <i className="bi bi-shield-lock-fill" />
        </div>
        <div className="min-w-0">
          <div className="topbar-title">Super Admin</div>
          <div className="topbar-sub text-truncate">
            {user?.name} · {user?.phone}
          </div>
        </div>
        <div className="ms-auto d-flex gap-2 align-items-center flex-wrap">
          <Link to="/" className="btn btn-outline-farm btn-sm">
            <i className="bi bi-house-door" /> Agency app
          </Link>
          <button type="button" className="btn btn-danger-soft btn-sm" onClick={handleLogout}>
            <i className="bi bi-box-arrow-right" /> Logout
          </button>
        </div>
      </header>

      <nav className="sa-nav">
        <NavLink to="/superadmin" end className={({ isActive }) => `sa-tab ${isActive ? 'active' : ''}`}>
          <i className="bi bi-people-fill" /> Users
        </NavLink>
        <NavLink to="/superadmin/data" className={({ isActive }) => `sa-tab ${isActive ? 'active' : ''}`}>
          <i className="bi bi-database-fill" /> All data
        </NavLink>
      </nav>

      <main className="content sa-content">
        <Outlet />
      </main>
    </div>
  );
}
