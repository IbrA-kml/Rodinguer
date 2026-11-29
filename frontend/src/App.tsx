import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RodiAuthProvider, useAuth } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import Login from './pages/Login';
import MascotLab from './pages/MascotLab';
import Model3D from './pages/Model3D';
import Panel from './pages/Panel';
import PlateList from './pages/PlateList';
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
          {/* Visualizador de la mascota (público, sin datos del taller) */}
          <Route path="mascota" element={<MascotLab />} />
          <Route
            index
            element={
              <RequireAuth>
                <Home />
              </RequireAuth>
            }
          />
          <Route path="matricules" element={<RequireAuth><PlateList /></RequireAuth>} />
          {/* Visor 3D sencer (render-WOW) amb pantalla completa: ?m=<matrícula> o ?v=<id vehicle> */}
          <Route path="model-3d" element={<RequireAuth><Model3D /></RequireAuth>} />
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
