import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorAlert, Loading } from '../components/Common.jsx';
import dayjs from 'dayjs';
import { daysLabel, digitsOnly, inr, nowStr } from '../utils.js';

export default function AddHarvestRecord() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [farmers, setFarmers] = useState([]);
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [farmerMode, setFarmerMode] = useState('existing');
  const [farmerId, setFarmerId] = useState(searchParams.get('farmerId') || '');
  const [newFarmer, setNewFarmer] = useState({ name: '', phone: '', village: '' });
  const [machineId, setMachineId] = useState(searchParams.get('machineId') || '');
  const [harvestDate, setHarvestDate] = useState(nowStr());
  const [acres, setAcres] = useState('');
  const [farmerPricingType, setFarmerPricingType] = useState('PER_ACRE');
  const [farmerRate, setFarmerRate] = useState('');
  const [machinePricingType, setMachinePricingType] = useState('PER_ACRE');
  const [machineRate, setMachineRate] = useState('');
  const [remarks, setRemarks] = useState('');

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [f, m] = await Promise.all([api.get('/farmers'), api.get('/machines')]);
      setFarmers(f);
      setMachines(m);
      const preFarmer = searchParams.get('farmerId');
      if (preFarmer && f.some((x) => x._id === preFarmer)) {
        setFarmerMode('existing');
        setFarmerId(preFarmer);
      }
      const preMachine = searchParams.get('machineId');
      if (preMachine && m.some((x) => x._id === preMachine)) applyMachine(m.find((x) => x._id === preMachine));
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedMachine = useMemo(() => machines.find((m) => m._id === machineId) || null, [machines, machineId]);
  const selectedFarmer = useMemo(() => farmers.find((f) => f._id === farmerId) || null, [farmers, farmerId]);

  function applyMachine(m) {
    setMachineId(m._id);
    if (m.ownership === 'AGENCY') {
      setMachinePricingType('FIXED');
      setMachineRate('0');
    } else {
      setMachinePricingType(m.pricingType || 'PER_ACRE');
      setMachineRate(m.rate !== undefined && m.rate !== null ? String(m.rate) : '');
    }
  }

  const acresNum = Math.max(0, Number(acres) || 0);
  const farmerRateNum = Math.max(0, Number(farmerRate) || 0);
  const machineRateNum = Math.max(0, Number(machineRate) || 0);
  const isAgency = selectedMachine?.ownership === 'AGENCY';

  const farmerTotal = farmerPricingType === 'PER_ACRE' ? acresNum * farmerRateNum : farmerRateNum;
  const machineTotal = isAgency ? 0 : machinePricingType === 'PER_ACRE' ? acresNum * machineRateNum : machineRateNum;
  const agencyMargin = isAgency ? farmerTotal : farmerTotal - machineTotal;

  const validate = () => {
    if (farmerMode === 'existing' && !farmerId) return 'Select a farmer, or switch to New Farmer.';
    if (farmerMode === 'new' && digitsOnly(newFarmer.phone).length < 10) return 'Enter the new farmer phone number (at least 10 digits).';
    if (!machineId) return 'Select the machine that completed the harvest.';
    if (!harvestDate) return 'Select the harvest date and time.';
    if (!acres || acresNum <= 0) return 'Enter acres harvested (more than 0).';
    if (farmerRate === '' || farmerRateNum < 0) return 'Enter the farmer rate.';
    if (!isAgency && (machineRate === '' || machineRateNum < 0)) return 'Enter the machine rate.';
    if (farmerPricingType === 'FIXED' && farmerRateNum <= 0) return 'Enter a farmer fixed amount.';
    return '';
  };

  const submit = async (sendWhatsApp) => {
    setError('');
    const msg = validate();
    if (msg) {
      setError(msg);
      return;
    }

    // Open a blank tab from the click so the WhatsApp link is not blocked.
    let waWindow = null;
    if (sendWhatsApp) {
      try {
        waWindow = window.open('about:blank', '_blank');
      } catch {
        waWindow = null;
      }
    }

    setBusy(true);
    try {
      const payload = {
        machineId,
        harvestDate,
        acres: acresNum,
        farmerPricingType,
        farmerRate: farmerRateNum,
        machinePricingType: isAgency ? 'FIXED' : machinePricingType,
        machineRate: isAgency ? 0 : machineRateNum,
        remarks,
        ...(farmerMode === 'existing' ? { farmerId } : { newFarmer }),
      };
      const record = await api.post('/harvest-records', payload);

      if (sendWhatsApp) {
        try {
          const wa = await api.post(`/harvest-records/${record._id}/whatsapp`);
          if (waWindow && !waWindow.closed) {
            waWindow.location.href = wa.whatsappUrl;
          } else {
            window.open(wa.whatsappUrl, '_blank', 'noopener');
          }
        } catch (waErr) {
          if (waWindow && !waWindow.closed) waWindow.close();
          navigate(`/harvest-records/${record._id}`, { state: { flash: `Record #${record.recordCode} saved, but WhatsApp could not open: ${waErr.message}` } });
          return;
        }
      }
      navigate(`/harvest-records/${record._id}`, {
        state: {
          flash: sendWhatsApp
            ? `Record #${record.recordCode} saved. WhatsApp opened — press Send in WhatsApp to deliver it.`
            : `Record #${record.recordCode} saved.`,
        },
      });
    } catch (err) {
      if (waWindow && !waWindow.closed) waWindow.close();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const dateDays = harvestDate && dayjs(harvestDate).isValid() ? Math.max(0, dayjs().startOf('day').diff(dayjs(harvestDate).startOf('day'), 'day')) : 0;

  return (
    <>
      <Link to="/harvest-records" className="back-link">
        <i className="bi bi-arrow-left" /> Harvest Records
      </Link>

      <ErrorAlert error={loadError} onRetry={load} />
      {error && <ErrorAlert error={{ message: error }} />}

      {loading ? (
        <Loading label="Loading farmers and machines…" />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(false);
          }}
          noValidate
          style={{ maxWidth: 720 }}
        >
          {/* Farmer */}
          <div className="farm-card mb-3">
            <div className="card-body">
              <div className="form-card-title">
                <i className="bi bi-person-fill" /> Farmer
              </div>
              <div className="mb-3">
                <div className="segmented">
                  <button type="button" className={farmerMode === 'existing' ? 'active' : ''} onClick={() => setFarmerMode('existing')}>
                    Existing
                  </button>
                  <button type="button" className={farmerMode === 'new' ? 'active' : ''} onClick={() => setFarmerMode('new')}>
                    New Farmer
                  </button>
                </div>
              </div>

              {farmerMode === 'existing' ? (
                <>
                  <label className="form-label">Select Farmer *</label>
                  <select className="form-select" value={farmerId} onChange={(e) => setFarmerId(e.target.value)}>
                    <option value="">Choose a farmer</option>
                    {farmers.map((f) => (
                      <option key={f._id} value={f._id}>
                        {f.name || 'Farmer'} · {f.phone}
                        {f.village ? ` · ${f.village}` : ''}
                      </option>
                    ))}
                  </select>
                  {farmers.length === 0 && (
                    <div className="form-hint">
                      No active farmers. Switch to <strong>New Farmer</strong> to add one.
                    </div>
                  )}
                  {selectedFarmer && (
                    <div className="form-hint mt-2">
                      {selectedFarmer.phone} · {selectedFarmer.village || 'No village'} · {selectedFarmer.totalRecords} record(s)
                      {selectedFarmer.totalPending > 0 && (
                        <span className="text-danger fw-semibold"> · {inr(selectedFarmer.totalPending)} pending</span>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="row g-2">
                  <div className="col-12">
                    <label className="form-label">Farmer Name</label>
                    <input
                      className="form-control"
                      placeholder="e.g., Ramesh Pawar"
                      value={newFarmer.name}
                      onChange={(e) => setNewFarmer({ ...newFarmer, name: e.target.value })}
                    />
                  </div>
                  <div className="col-12">
                    <label className="form-label">Phone Number *</label>
                    <div className="input-group">
                      <span className="input-group-text">+91</span>
                      <input
                        className="form-control"
                        placeholder="10-digit mobile"
                        value={newFarmer.phone}
                        onChange={(e) => setNewFarmer({ ...newFarmer, phone: e.target.value })}
                        inputMode="numeric"
                      />
                    </div>
                  </div>
                  <div className="col-12">
                    <label className="form-label">Village</label>
                    <input
                      className="form-control"
                      placeholder="e.g., Shirur"
                      value={newFarmer.village}
                      onChange={(e) => setNewFarmer({ ...newFarmer, village: e.target.value })}
                    />
                  </div>
                  <div className="col-12">
                    <div className="form-hint">If an active farmer has this phone number, that profile is used.</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Harvest + farmer pricing */}
          <div className="farm-card mb-3">
            <div className="card-body">
              <div className="form-card-title">
                <i className="bi bi-calendar-check-fill" /> Harvest
              </div>
              <div className="row g-2">
                <div className="col-12">
                  <label className="form-label">Harvest Date &amp; Time *</label>
                  <input type="datetime-local" className="form-control" max={nowStr()} value={harvestDate} onChange={(e) => setHarvestDate(e.target.value)} />
                  <div className="form-hint">{daysLabel(dateDays)}</div>
                </div>
                <div className="col-6">
                  <label className="form-label">Acres *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    className="form-control"
                    placeholder="e.g., 5"
                    value={acres}
                    onChange={(e) => setAcres(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-section-title mt-3">
                <i className="bi bi-cash-coin" /> Farmer Bill
              </div>
              <div className="row g-2">
                <div className="col-6">
                  <label className="form-label">Pricing Type</label>
                  <select className="form-select" value={farmerPricingType} onChange={(e) => setFarmerPricingType(e.target.value)}>
                    <option value="PER_ACRE">Per Acre</option>
                    <option value="FIXED">Fixed Amount</option>
                  </select>
                </div>
                <div className="col-6">
                  <label className="form-label">{farmerPricingType === 'PER_ACRE' ? 'Rate per Acre (₹) *' : 'Fixed Amount (₹) *'}</label>
                  <div className="input-group">
                    <span className="input-group-text">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      className="form-control"
                      placeholder={farmerPricingType === 'PER_ACRE' ? 'e.g., 2000' : 'e.g., 10000'}
                      value={farmerRate}
                      onChange={(e) => setFarmerRate(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Machine */}
          <div className="farm-card mb-3">
            <div className="card-body">
              <div className="form-card-title">
                <i className="bi bi-truck" /> Machine
              </div>
              <div className="mb-2">
                <label className="form-label">Select Machine *</label>
                <select className="form-select" value={machineId} onChange={(e) => applyMachine(machines.find((m) => m._id === e.target.value) || null)}>
                  <option value="">Choose a machine</option>
                  {machines.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.name} · {m.ownership === 'AGENCY' ? 'Agency owned' : `Rented · ${m.ownerName || 'owner'}`}
                    </option>
                  ))}
                </select>
                {machines.length === 0 && (
                  <div className="form-hint">
                    No active machines. <Link to="/machines">Add a machine</Link> first.
                  </div>
                )}
              </div>

              {selectedMachine && isAgency && (
                <div className="farm-alert farm-alert-info mb-2">
                  <i className="bi bi-info-circle-fill" />
                  <div className="small">Agency-owned machine: no owner payout. Expenses on this machine are agency costs.</div>
                </div>
              )}

              {selectedMachine && !isAgency && (
                <div className="row g-2">
                  <div className="col-6">
                    <label className="form-label">Machine Pricing</label>
                    <select className="form-select" value={machinePricingType} onChange={(e) => setMachinePricingType(e.target.value)}>
                      <option value="PER_ACRE">Per Acre</option>
                      <option value="PER_DAY">Per Day</option>
                      <option value="FIXED">Fixed Amount</option>
                    </select>
                  </div>
                  <div className="col-6">
                    <label className="form-label">
                      {machinePricingType === 'PER_ACRE' ? 'Rate per Acre (₹) *' : machinePricingType === 'PER_DAY' ? 'Rate per Day (₹) *' : 'Fixed Amount (₹) *'}
                    </label>
                    <div className="input-group">
                      <span className="input-group-text">₹</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        className="form-control"
                        placeholder="e.g., 1500"
                        value={machineRate}
                        onChange={(e) => setMachineRate(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="col-12">
                    <div className="form-hint">Rented from {selectedMachine.ownerName}. Expenses reduce the owner payout.</div>
                  </div>
                </div>
              )}

              <div className="mt-3">
                <label className="form-label">Remarks</label>
                <textarea className="form-control" rows="2" placeholder="Optional notes" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              </div>
            </div>
          </div>

          {/* Summary */}
          <div className="farm-card mb-3">
            <div className="card-body">
              <div className="form-card-title">
                <i className="bi bi-calculator" /> Bill Summary
              </div>
              <div className="calc-box">
                <div className="calc-row">
                  <span className="muted">Farmer bill</span>
                  <strong className="money">{inr(farmerTotal)}</strong>
                </div>
                <div className="calc-row">
                  <span className="muted">Machine amount (gross)</span>
                  <strong className="money">{inr(machineTotal)}</strong>
                </div>
                <div className="calc-row total">
                  <span>{isAgency ? 'Margin' : 'Agency margin'}</span>
                  <span>{inr(agencyMargin)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="save-bar">
            <button type="button" className="btn btn-wa" disabled={busy} onClick={() => submit(true)}>
              {busy ? (
                <>
                  <span className="spinner-border spinner-border-sm" /> Saving…
                </>
              ) : (
                <>
                  <i className="bi bi-whatsapp" /> Save &amp; WhatsApp
                </>
              )}
            </button>
            <button type="submit" className="btn btn-farm" disabled={busy}>
              <i className="bi bi-check2" /> Save
            </button>
          </div>
        </form>
      )}
    </>
  );
}
