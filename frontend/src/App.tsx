import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RodiAuthProvider } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import Login from './pages/Login';
import MascotLab from './pages/MascotLab';
import Panel from './pages/Panel';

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
                <Panel />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </RodiAuthProvider>
    </BrowserRouter>
  );
}
