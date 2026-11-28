import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { RodiAuthProvider } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import { AppLayout } from './components/layout/AppLayout';
import { ToastProvider } from './components/ui';
import Dashboard from './pages/Dashboard';
import InspectionWizard from './pages/InspectionWizard';
import Inspections from './pages/Inspections';
import Login from './pages/Login';
import NewInspection from './pages/NewInspection';
import NotFound from './pages/NotFound';
import ReportDetail from './pages/ReportDetail';
import Reports from './pages/Reports';
import RodiAI from './pages/RodiAI';
import Tires from './pages/Tires';
import Timamfaya from './pages/Timamfaya';

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <RodiAuthProvider>
          <Routes>
            <Route path="login" element={<Login />} />
            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Dashboard />} />
              <Route path="nueva-inspeccion" element={<NewInspection />} />
              <Route path="inspecciones" element={<Inspections />} />
              <Route path="inspecciones/:id" element={<InspectionWizard />} />
              <Route path="rodi-ai" element={<RodiAI />} />
              <Route path="neumaticos" element={<Tires />} />
              <Route path="timamfaya" element={<Timamfaya />} />
              <Route path="informes" element={<Reports />} />
              <Route path="informes/:id" element={<ReportDetail />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </RodiAuthProvider>
      </BrowserRouter>
    </ToastProvider>
  );
}
