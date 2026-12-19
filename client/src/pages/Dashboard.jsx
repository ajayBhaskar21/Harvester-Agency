import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorAlert, Loading, StatusPill, EmptyState } from '../components/Common.jsx';
import { PAYMENT_STATUS, inr, fmtDateTime, daysLabel } from '../utils.js';

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.get('/dashboard/summary'));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <Loading label="Loading dashboard…" />;
  if (error && !data) return <ErrorAlert error={error} onRetry={load} />;

  const k = data.kpis;

  return (
    <>
      {error && <ErrorAlert error={error} onRetry={load} />}

      <div className="hero-card mb-3">
        <div className="d-flex justify-content-between align-items-start gap-2 position-relative">
          <div>
            <div className="label">To collect from farmers</div>
            <div className="amount">{inr(k.farmerPending)}</div>
            <div className="sub">
              {k.pendingFarmersCount} open bill{k.pendingFarmersCount === 1 ? '' : 's'} · Collected {inr(k.farmerCollected)} of {inr(k.farmerBilled)}
            </div>
          </div>
        </div>
        <div className="d-flex gap-2 mt-3 position-relative">
          <Link to="/pending-payments" className="btn btn-sm hero-btn flex-fill">
            <i className="bi bi-cash-coin" /> Collect Payments
          </Link>
          <Link to="/harvest-records/new" className="btn btn-sm btn-light flex-fill">
            <i className="bi bi-plus-lg" /> Add Record
          </Link>
        </div>
      </div>

      <div className="row g-2 g-md-3 mb-3">
        <div className="col-6">
          <Link to="/machine-settlements" className="kpi-card kpi-wheat d-block text-decoration-none" style={{ color: 'inherit' }}>
            <div className="kpi-label">To pay owners</div>
            <div className="kpi-value">{inr(k.ownerPending)}</div>
            <div className="kpi-note">Net payable {inr(k.ownerNetPayable)}</div>
          </Link>
        </div>
        <div className="col-6">
          <Link to="/machine-settlements" className="kpi-card kpi-green d-block text-decoration-none" style={{ color: 'inherit' }}>
            <div className="kpi-label">Agency profit</div>
            <div className="kpi-value">{inr(k.agencyNetProfit)}</div>
            <div className="kpi-note">After machine cost &amp; expenses</div>
          </Link>
        </div>
      </div>

      <div className="quick-grid mb-4">
        <Link to="/harvest-records/new" className="quick-item">
          <i className="bi bi-plus-circle-fill" />
          <span>Add Record</span>
        </Link>
        <Link to="/harvest-records" className="quick-item">
          <i className="bi bi-journal-text" />
          <span>Records</span>
        </Link>
        <Link to="/farmers" className="quick-item">
          <i className="bi bi-people-fill" />
          <span>Farmers</span>
        </Link>
        <Link to="/expenses" className="quick-item">
          <i className="bi bi-receipt-cutoff" />
          <span>Expenses</span>
        </Link>
      </div>

      <div className="section-head">
        <h2>Pending Payments</h2>
        <Link to="/pending-payments">
          View all <i className="bi bi-arrow-right" />
        </Link>
      </div>
      {data.pendingFarmers.length === 0 ? (
        <div className="farm-card mb-4">
          <EmptyState icon="bi-emoji-smile" title="All farmers are settled">
            No pending farmer payments right now.
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack mb-4">
          {data.pendingFarmers.slice(0, 4).map((r) => (
            <Link key={r._id} to={`/harvest-records/${r._id}`} className="list-card">
              <div className="list-avatar red">{r.farmer?.name?.[0]?.toUpperCase() || 'F'}</div>
              <div className="list-main">
                <div className="list-title">{r.farmer?.name || 'Farmer'}</div>
                <div className="list-sub">
                  #{r.recordCode} · {fmtDateTime(r.harvestDate)} · {daysLabel(r.daysSinceHarvest)}
                </div>
              </div>
              <div className="list-side">
                <div className="list-amount money-danger">{inr(r.farmerPendingAmount)}</div>
                <div className="small muted">of {inr(r.totalFarmerAmount)}</div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="section-head">
        <h2>Recent Records</h2>
        <Link to="/harvest-records">
          View all <i className="bi bi-arrow-right" />
        </Link>
      </div>
      {data.recentRecords.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-journal-plus" title="No harvest records yet">
            <Link to="/harvest-records/new">Add your first completed harvest record</Link>
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack">
          {data.recentRecords.slice(0, 4).map((r) => (
            <Link key={r._id} to={`/harvest-records/${r._id}`} className="list-card">
              <div className="list-avatar">{r.farmer?.name?.[0]?.toUpperCase() || 'F'}</div>
              <div className="list-main">
                <div className="list-title">
                  {r.farmer?.name || 'Farmer'} <span className="muted fw-normal">· #{r.recordCode}</span>
                </div>
                <div className="list-sub">
                  {r.machine?.name} · {fmtDateTime(r.harvestDate)}
                </div>
              </div>
              <div className="list-side">
                <div className="list-amount">{inr(r.totalFarmerAmount)}</div>
                <StatusPill map={PAYMENT_STATUS} value={r.paymentStatus} />
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="d-grid mt-4">
        <button type="button" className="btn btn-outline-farm btn-sm" onClick={load} disabled={loading}>
          <i className={`bi bi-arrow-clockwise ${loading ? 'spin' : ''}`} /> Refresh
        </button>
      </div>
      <style>{`.spin{display:inline-block;animation:spin .9s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </>
  );
}
