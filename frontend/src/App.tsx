import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RodiAuthProvider, useAuth } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import Login from './pages/Login';
import Panel from './pages/Panel';
import Garage from './pages/client/Garage';
import VehicleDetail from './pages/client/VehicleDetail';

/** El cliente entra a "Mis vehículos"; mecánico y admin, al panel del taller. */
function Home() {
  const { user } = useAuth();
  return user?.role === 'cliente' ? <Garage /> : <Panel />;
}

export default function App() {
  return (
    <BrowserRouter>
      <RodiAuthProvider>
        <Routes>
          <Route path="login" element={<Login />} />
          <Route
            index
            element={
              <RequireAuth>
                <Home />
              </RequireAuth>
            }
          />
          <Route
            path="vehiculos/:id"
            element={
              <RequireAuth>
                <VehicleDetail />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </RodiAuthProvider>
    </BrowserRouter>
  );
}
