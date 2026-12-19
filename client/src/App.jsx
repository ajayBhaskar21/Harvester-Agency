import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Farmers from './pages/Farmers.jsx';
import FarmerDetail from './pages/FarmerDetail.jsx';
import Machines from './pages/Machines.jsx';
import AddHarvestRecord from './pages/AddHarvestRecord.jsx';
import HarvestRecords from './pages/HarvestRecords.jsx';
import HarvestRecordDetail from './pages/HarvestRecordDetail.jsx';
import PendingPayments from './pages/PendingPayments.jsx';
import MachineSettlements from './pages/MachineSettlements.jsx';
import SettlementDetail from './pages/SettlementDetail.jsx';
import MachineExpenses from './pages/MachineExpenses.jsx';

function FullScreenLoader() {
  return (
    <div className="screen-loader">
      <div className="brand-badge">
        <i className="bi bi-flower1" />
      </div>
      <div className="spinner-border" role="status" />
      <div className="muted small">Checking your session…</div>
    </div>
  );
}

function Protected({ children }) {
  const { user, checking } = useAuth();
  if (checking) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  const { user, checking } = useAuth();
  return (
    <Routes>
      <Route
        path="/login"
        element={checking ? <FullScreenLoader /> : user ? <Navigate to="/" replace /> : <Login />}
      />
      <Route
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/farmers" element={<Farmers />} />
        <Route path="/farmers/:id" element={<FarmerDetail />} />
        <Route path="/machines" element={<Machines />} />
        <Route path="/harvest-records/new" element={<AddHarvestRecord />} />
        <Route path="/harvest-records" element={<HarvestRecords />} />
        <Route path="/harvest-records/:id" element={<HarvestRecordDetail />} />
        <Route path="/pending-payments" element={<PendingPayments />} />
        <Route path="/machine-settlements" element={<MachineSettlements />} />
        <Route path="/machine-settlements/:id" element={<SettlementDetail />} />
        <Route path="/expenses" element={<MachineExpenses />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
