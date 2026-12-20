import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import dayjs from 'dayjs';
import { initials } from '../utils.js';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'bi-house-door-fill', end: true },
  { to: '/harvest-records/new', label: 'Add Harvest Record', icon: 'bi-plus-circle-fill', cta: true },
  { to: '/harvest-records', label: 'Harvest Records', icon: 'bi-journal-text', end: true },
  { to: '/pending-payments', label: 'Pending Payments', icon: 'bi-cash-coin', end: true },
  { to: '/machine-settlements', label: 'Machine Settlements', icon: 'bi-wallet2' },
  { to: '/expenses', label: 'Machine Expenses', icon: 'bi-receipt-cutoff' },
  { to: '/farmers', label: 'Farmers', icon: 'bi-people-fill' },
  { to: '/machines', label: 'Machines', icon: 'bi-truck' },
];

const TITLES = [
  ['/harvest-records/new', 'Add Harvest Record'],
  ['/harvest-records/', 'Harvest Record'],
  ['/harvest-records', 'Harvest Records'],
  ['/farmers/', 'Farmer Profile'],
  ['/farmers', 'Farmers'],
  ['/machines', 'Machines'],
  ['/pending-payments', 'Pending Payments'],
  ['/machine-settlements/', 'Settlement'],
  ['/machine-settlements', 'Settlements'],
  ['/expenses', 'Machine Expenses'],
  ['/', 'Dashboard'],
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const title = TITLES.find(([prefix]) => (prefix === '/' ? location.pathname === '/' : location.pathname.startsWith(prefix)))?.[1] || 'Harvester Agency';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const userInitials = initials(user?.name || 'Admin');

  const fullName = (user?.name || 'Admin').trim();
  const firstName = fullName.split(/\s+/)[0];
  const shortName = fullName.length <= 10 ? fullName : firstName.length <= 10 ? firstName : `${firstName.slice(0, 8)}…`;

  const navItems = user?.role === 'SUPERADMIN' ? [...NAV, { to: '/superadmin', label: 'Super Admin', icon: 'bi-shield-lock-fill' }] : NAV;

  const navLinks = (variant) =>
    navItems.map((item) =>
      item.cta && variant === 'drawer' ? null : (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) => `side-link ${item.cta ? 'side-cta' : ''} ${isActive ? 'active' : ''}`}
        >
          <i className={`bi ${item.icon}`} />
          <span>{item.label}</span>
        </NavLink>
      )
    );

  return (
    <div className="app-shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="side-brand">
          <div className="brand-badge">
            <i className="bi bi-flower1" />
          </div>
          <div className="min-w-0">
            <div className="brand-name text-truncate">{shortName}</div>
            <div className="brand-sub">Harvester Agency</div>
          </div>
          <button type="button" className="btn-close-farm side-close" onClick={() => setOpen(false)} aria-label="Close menu">
            <i className="bi bi-x-lg" />
          </button>
        </div>

        <nav className="side-nav">
          <NavLink to="/harvest-records/new" className={({ isActive }) => `side-link side-cta ${isActive ? 'active' : ''}`}>
            <i className="bi bi-plus-circle-fill" />
            <span>Add Harvest Record</span>
          </NavLink>
          {navLinks('sidebar')}
        </nav>

        <div className="side-foot">
          <div className="side-user">
            <div className="avatar">{userInitials}</div>
            <div className="min-w-0">
              <div className="fw-bold text-truncate">{user?.name || 'Admin'}</div>
              <div className="small side-muted">{user?.phone}</div>
            </div>
          </div>
          <button type="button" className="btn btn-logout w-100" onClick={handleLogout}>
            <i className="bi bi-box-arrow-right me-1" /> Logout
          </button>
        </div>
      </aside>

      <div className={`side-backdrop ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />

      <div className="main-area">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Open menu">
            <i className="bi bi-list" />
          </button>
          <div className="min-w-0 flex-grow-1">
            <div className="topbar-title text-truncate">{title}</div>
            <div className="topbar-sub">{dayjs().format('ddd, DD MMM YYYY')}</div>
          </div>
          <button type="button" className="avatar avatar-btn" onClick={() => setOpen(true)} aria-label="Account menu">
            {userInitials}
          </button>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Main navigation">
        <NavLink to="/" end className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
          <i className="bi bi-house-door-fill" />
          <span>Home</span>
        </NavLink>
        <NavLink to="/harvest-records" end className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
          <i className="bi bi-journal-text" />
          <span>Records</span>
        </NavLink>
        <div className="bottom-fab-wrap">
          <NavLink to="/harvest-records/new" className={({ isActive }) => `bottom-fab ${isActive ? 'active' : ''}`} aria-label="Add harvest record">
            <i className="bi bi-plus-lg" />
          </NavLink>
        </div>
        <NavLink to="/pending-payments" className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
          <i className="bi bi-cash-coin" />
          <span>Dues</span>
        </NavLink>
        <button type="button" className="bottom-item" onClick={() => setOpen(true)}>
          <i className="bi bi-grid-fill" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
