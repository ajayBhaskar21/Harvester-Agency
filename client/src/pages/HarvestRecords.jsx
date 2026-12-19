import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorAlert, Loading, StatusPill } from '../components/Common.jsx';
import { PAYMENT_STATUS, RECORD_STATUS, fmtDateTime, inr } from '../utils.js';

export default function HarvestRecords() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({ q: '', paymentStatus: '', recordStatus: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRecords(await api.get('/harvest-records', filters));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <>
      <ErrorAlert error={error} onRetry={load} />

      <div className="search-row">
        <div className="input-group">
          <span className="input-group-text">
            <i className="bi bi-search" />
          </span>
          <input
            className="form-control"
            placeholder="Search code, farmer, phone"
            value={filters.q}
            onChange={(e) => setFilter('q', e.target.value)}
            aria-label="Search records"
          />
        </div>
      </div>

      <div className="d-flex gap-2 mb-3">
        <select
          className="form-select"
          value={filters.paymentStatus}
          onChange={(e) => setFilter('paymentStatus', e.target.value)}
          aria-label="Payment status"
        >
          <option value="">All payments</option>
          <option value="UNPAID">Unpaid</option>
          <option value="PARTIAL">Partial</option>
          <option value="PAID">Paid</option>
        </select>
        <select
          className="form-select"
          value={filters.recordStatus}
          onChange={(e) => setFilter('recordStatus', e.target.value)}
          aria-label="Record status"
        >
          <option value="">All records</option>
          <option value="OPEN">Open</option>
          <option value="CLOSED">Closed</option>
        </select>
        {hasFilters && (
          <button type="button" className="btn btn-outline-farm btn-sm" onClick={() => setFilters({ q: '', paymentStatus: '', recordStatus: '' })} aria-label="Clear filters">
            <i className="bi bi-x-lg" />
          </button>
        )}
      </div>

      {loading && records.length === 0 ? (
        <Loading label="Loading records…" />
      ) : records.length === 0 ? (
        <div className="farm-card">
          <EmptyState icon="bi-journal-text" title="No harvest records found">
            {hasFilters ? 'Try different filters.' : 'Tap + to add your first completed harvest record.'}
          </EmptyState>
        </div>
      ) : (
        <div className="list-stack" style={{ opacity: loading ? 0.6 : 1 }}>
          {records.map((r) => (
            <Link key={r._id} to={`/harvest-records/${r._id}`} className="list-card">
              <div className="list-main">
                <div className="list-title">
                  {r.farmer?.name || 'Farmer'} <span className="muted fw-normal">#{r.recordCode}</span>
                </div>
                <div className="list-sub">
                  {r.machine?.name || 'Machine'} · {fmtDateTime(r.harvestDate)} · {r.acres} ac
                </div>
                <div className="d-flex gap-1 flex-wrap mt-2">
                  <StatusPill map={PAYMENT_STATUS} value={r.paymentStatus} />
                  <StatusPill map={RECORD_STATUS} value={r.recordStatus} />
                  {r.closeReason === 'WRITTEN_OFF' && <span className="pill pill-danger">Written off</span>}
                </div>
              </div>
              <div className="list-side">
                <div className="list-amount">{inr(r.totalFarmerAmount)}</div>
                <div className={`small fw-semibold ${r.farmerPendingAmount > 0 ? 'money-danger' : 'money-success'}`}>
                  {inr(r.farmerPendingAmount)} due
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
