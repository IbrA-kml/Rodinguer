import React, { useState } from 'react';
import {
  LogOut,
  ShieldCheck,
  Wrench,
  User,
  Bot,
  Database,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useRodiAuth } from '../auth/AuthContext';
import { DEMO_TIRES, ROLE_METADATA, type TireHealthItem } from '../types/auth';
import { TireScene3D } from './TireScene3D';
import { Video360Uploader } from './Video360Uploader';
import { TirePhotoUploader } from './TirePhotoUploader';

export const RoleDashboard: React.FC = () => {
  const { user, logout, apiFetch } = useRodiAuth();
  const [selectedTire, setSelectedTire] = useState<TireHealthItem>(DEMO_TIRES[0]);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [cibaPending, setCibaPending] = useState(false);
  const [inspectionStatus, setInspectionStatus] = useState<string | null>(null);
  const [manualTread, setManualTread] = useState('4.2');

  if (!user) return null;
  const meta = ROLE_METADATA[user.role];

  const handleInvokeAgent = async (toolName: string, cibaApproved = false) => {
    setAiResponse('Consultando Auth0 for AI Agents...');
    try {
      const res = await apiFetch('/api/ai-agent/invoke', {
        method: 'POST',
        body: JSON.stringify({ toolName, cibaApproved }),
      });
      const json = await res.json();
      if (res.status === 202) {
        setCibaPending(true);
        setAiResponse(json.reason || 'Aprobación CIBA requerida.');
      } else if (!res.ok) {
        setCibaPending(false);
        setAiResponse(json.reason || json.message || 'Acceso denegado por Auth0 RBAC.');
      } else {
        setCibaPending(false);
        setAiResponse(json.message);
      }
    } catch {
      if (toolName === 'approve_tire_replacement' && !cibaApproved) {
        setCibaPending(true);
        setAiResponse(
          '[Simulación offline] Auth0 CIBA: confirma explícitamente la sustitución del eje delantero.'
        );
      } else {
        setCibaPending(false);
        setAiResponse(
          `[Simulación offline] Herramienta '${toolName}' autorizada para el rol '${user.role}'.`
        );
      }
    }
  };

  const handleQuickInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    const mm = Number(manualTread);
    try {
      const res = await apiFetch('/api/inspections', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: '33333333-3333-3333-3333-333333333301',
          position: selectedTire.position,
          innerMm: mm,
          centerMm: mm,
          outerMm: mm,
          treadMethod: 'manual_gauge',
          detectedBrand: 'Michelin',
          detectedSize: selectedTire.size,
        }),
      });
      if (res.ok) {
        setInspectionStatus(`Medición (${mm} mm) guardada en TigerData hypertable tire_inspections.`);
      } else {
        setInspectionStatus('API respondió con error (verifica que server/ y TigerData estén activos).');
      }
    } catch {
      setInspectionStatus(`Medición (${mm} mm) preparada para TigerData (inicia server/ para persistir).`);
    }
  };

  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand-mark">RODI VIEW</span>
          <span className="role-pill" style={{ borderColor: meta.accent, color: meta.accent }}>
            {user.role === 'cliente' && <User size={14} />}
            {user.role === 'mecanico' && <Wrench size={14} />}
            {user.role === 'admin' && <ShieldCheck size={14} />}
            <span>Rol: {meta.title}</span>
          </span>
          {user.isDemo && <span className="demo-tag">Modo Demo</span>}
        </div>
        <div className="topbar-right">
          <div className="user-chip">
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </div>
          <button type="button" className="btn-logout" onClick={logout}>
            <LogOut size={16} />
            <span>Salir</span>
          </button>
        </div>
      </header>

      <main className="dashboard-grid">
        <section className="panel panel-3d">
          <div className="panel-title">
            <h2>Inspección 3D — CUPRA Formentor VZ (4821-MTR)</h2>
            <small>Datos sincronizados con TigerData (`v_vehicle_latest_tire_health`)</small>
          </div>

          <TireScene3D
            healthStatus={selectedTire.status}
            treadMm={selectedTire.minMm}
            label={`${selectedTire.label} • ${selectedTire.size}`}
          />

          <div className="tire-selector-row">
            {DEMO_TIRES.map((t) => (
              <button
                key={t.position}
                type="button"
                className={`tire-card status-border-${t.status} ${
                  selectedTire.position === t.position ? 'selected' : ''
                }`}
                onClick={() => setSelectedTire(t)}
              >
                <span className="tire-pos">{t.label}</span>
                <strong>{t.minMm.toFixed(1)} mm</strong>
                <small>DOT {t.dot}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="panel panel-controls">
          <div className="panel-title">
            <h2>
              <Bot size={18} /> Auth0 for AI Agents (`rodi-tire-advisor`)
            </h2>
            <small>Permisos delegados según rol Auth0 + Human-in-the-Loop (CIBA)</small>
          </div>

          <div className="agent-actions">
            {user.role === 'cliente' && (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleInvokeAgent('get_own_tire_health')}
                >
                  Consultar salud de mis neumáticos
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => handleInvokeAgent('approve_tire_replacement', false)}
                >
                  Solicitar cambio eje delantero (Auth0 CIBA)
                </button>
                {cibaPending && (
                  <button
                    type="button"
                    className="btn-approve"
                    onClick={() => handleInvokeAgent('approve_tire_replacement', true)}
                  >
                    <CheckCircle2 size={16} /> Confirmar aprobación CIBA
                  </button>
                )}
              </>
            )}

            {user.role === 'mecanico' && (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => handleInvokeAgent('analyze_sidewall_telemetry')}
                >
                  Revisar detecciones OCR pendientes (`requires_review`)
                </button>
                <form className="inspection-form" onSubmit={handleQuickInspection}>
                  <label>
                    Registrar profundidad manual ({selectedTire.label}) en mm:
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="12"
                      value={manualTread}
                      onChange={(e) => setManualTread(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="btn-secondary">
                    Guardar en TigerData
                  </button>
                </form>
                {inspectionStatus && <p className="status-msg">{inspectionStatus}</p>}
              </>
            )}

            {user.role === 'admin' && (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => handleInvokeAgent('query_workshop_analytics')}
                >
                  Ejecutar analítica TimescaleDB Toolkit (`daily_workshop_inspections`)
                </button>
                <div className="admin-metrics">
                  <div className="metric-box">
                    <span>Usuarios Auth0</span>
                    <strong>3 roles activos</strong>
                    <small>cliente • mecanico • admin</small>
                  </div>
                  <div className="metric-box">
                    <span>Latencia IA p95</span>
                    <strong>278 ms</strong>
                    <small>approx_percentile(0.95)</small>
                  </div>
                  <div className="metric-box">
                    <span>Neumáticos críticos</span>
                    <strong>1 alerta</strong>
                    <small>&lt; 1.6 mm legal</small>
                  </div>
                </div>
              </>
            )}
          </div>

          {aiResponse && (
            <div className="ai-response-box">
              <AlertTriangle size={16} />
              <span>{aiResponse}</span>
            </div>
          )}

          <div className="permissions-panel">
            <h3>
              <Database size={16} /> Claims Auth0 & Políticas RLS TigerData
            </h3>
            <div className="perm-chips">
              {user.permissions.map((perm) => (
                <code key={perm}>{perm}</code>
              ))}
            </div>
          </div>
        </section>
      </main>

      <div className="dashboard-media-grid">
        <Video360Uploader />
        <TirePhotoUploader defaultPosition={selectedTire.position} />
      </div>
    </div>
  );
};
