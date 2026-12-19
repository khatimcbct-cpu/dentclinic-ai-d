import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from './i18n/I18nContext';
import { DataProvider } from './store/DataStore';
import { FeedbackProvider } from './components/ui';
import { AppLayout } from './components/layout/AppLayout';
import Dashboard from './pages/Dashboard';
import OperationsPage from './pages/operations/OperationsPage';
import OperationDetail from './pages/operations/OperationDetail';
import LiveMap from './pages/LiveMap';
import ZonesPage from './pages/zones/ZonesPage';
import ZoneDetail from './pages/zones/ZoneDetail';
import FleetPage from './pages/fleet/FleetPage';
import VehicleDetail from './pages/fleet/VehicleDetail';
import EmployeesPage from './pages/employees/EmployeesPage';
import EmployeeDetail from './pages/employees/EmployeeDetail';
import TeamsPage from './pages/teams/TeamsPage';
import TeamDetail from './pages/teams/TeamDetail';
import WastePage from './pages/waste/WastePage';
import RecyclingPage from './pages/recycling/RecyclingPage';
import ContainersPage from './pages/containers/ContainersPage';
import ContainerDetail from './pages/containers/ContainerDetail';
import ScanPage from './pages/containers/ScanPage';
import ComplaintsPage from './pages/complaints/ComplaintsPage';
import ComplaintDetail from './pages/complaints/ComplaintDetail';
import ReportsPage from './pages/reports/ReportsPage';
import FinancePage from './pages/finance/FinancePage';
import UsersPage from './pages/users/UsersPage';
import SettingsPage from './pages/settings/SettingsPage';
import GuidePage from './pages/GuidePage';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <I18nProvider>
      <DataProvider>
        <FeedbackProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<AppLayout />}>
                <Route index element={<Dashboard />} />
                <Route path="operations" element={<OperationsPage />} />
                <Route path="operations/:id" element={<OperationDetail />} />
                <Route path="map" element={<LiveMap />} />
                <Route path="zones" element={<ZonesPage />} />
                <Route path="zones/:id" element={<ZoneDetail />} />
                <Route path="fleet" element={<FleetPage />} />
                <Route path="fleet/:id" element={<VehicleDetail />} />
                <Route path="employees" element={<EmployeesPage />} />
                <Route path="employees/:id" element={<EmployeeDetail />} />
                <Route path="teams" element={<TeamsPage />} />
                <Route path="teams/:id" element={<TeamDetail />} />
                <Route path="waste" element={<WastePage />} />
                <Route path="recycling" element={<RecyclingPage />} />
                <Route path="containers" element={<ContainersPage />} />
                <Route path="containers/scan" element={<ScanPage />} />
                <Route path="containers/:id" element={<ContainerDetail />} />
                <Route path="complaints" element={<ComplaintsPage />} />
                <Route path="complaints/:id" element={<ComplaintDetail />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="finance" element={<FinancePage />} />
                <Route path="users" element={<UsersPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="guide" element={<GuidePage />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </FeedbackProvider>
      </DataProvider>
    </I18nProvider>
  );
}
