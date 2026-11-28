import { ArrowRight, FlaskConical, LogIn } from "lucide-react";
import { useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import {
  auth0Configured,
  demoAllowed,
  isSecureOrigin,
  useAuth,
} from "@/auth/AuthContext";
import { ROLES, ROLE_META, type UserRole } from "@/auth/roles";
import { SessionLoading } from "@/auth/SessionLoading";
import { Logo } from "@/components/layout/Logo";
import { Button, Notice } from "@/components/ui";

function unavailableReason(): string | null {
  if (!auth0Configured)
    return "Auth0 no está configurado en este entorno. Puedes entrar en modo demo.";
  if (!isSecureOrigin)
    return "Auth0 necesita HTTPS o localhost. Desde esta dirección solo funciona el modo demo.";
  return null;
}

export default function Login() {
  const { user, isLoading, canUseAuth0, error, loginWithAuth0, loginDemo } =
    useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const [role, setRole] = useState<UserRole>("mecanico");
  const [redirecting, setRedirecting] = useState(false);
  const [visualOk, setVisualOk] = useState(true);

  if (isLoading) return <SessionLoading />;
  if (user) return <Navigate to={from} replace />;

  const reason = canUseAuth0 ? null : unavailableReason();
  const demoIsMain = !canUseAuth0 && demoAllowed;

  const goAuth0 = async (signup = false) => {
    setRedirecting(true);
    try {
      await loginWithAuth0({ role, returnTo: from, signup });
    } catch {
      setRedirecting(false);
    }
  };

  const auth0Block = (
    <div className="login-actions">
      <Button
        variant={demoIsMain ? "secondary" : "dark"}
        size="lg"
        block
        iconRight={<ArrowRight />}
        icon={<LogIn />}
        loading={redirecting}
        disabled={!canUseAuth0}
        onClick={() => goAuth0(false)}
      >
        Entrar con Auth0
      </Button>
      {reason && <p className="login-note">{reason}</p>}
      {error && (
        <Notice tone="neutral" className="login-error">
          No se ha podido iniciar sesión: {error}
        </Notice>
      )}
      {canUseAuth0 && (
        <button
          type="button"
          className="login-link"
          onClick={() => goAuth0(true)}
          disabled={redirecting}
        >
          Crear una cuenta nueva
        </button>
      )}
    </div>
  );

  const demoBlock = (
    <div className="login-actions">
      <Button
        variant={demoIsMain ? "dark" : "secondary"}
        size="lg"
        block
        icon={<FlaskConical />}
        onClick={() => loginDemo(role)}
      >
        Entrar en modo demo
      </Button>
      <p className="login-note">
        Datos de demostración, sin cuenta. Los cambios se pierden al recargar.
      </p>
    </div>
  );

  return (
    <div className={`login${visualOk ? "" : " no-visual"}`}>
      {visualOk && (
        <div className="login-visual">
          <img
            onError={() => setVisualOk(false)}
            src="/rodi-assets/app-timamfaya.jpg"
            alt="Pantalla Timamfaya de RODI VISION: un Seat León en 3D con tres daños marcados sobre la carrocería"
            width={2160}
            height={1350}
          />
        </div>
      )}

      <main className="login-panel">
        <div className="login-head">
          <Logo light />
        </div>

        <div className="login-body">
          <h1>Accede a RODI VISION</h1>
          <p className="login-lead">
            Inspección de vehículos con IA para los talleres Rodi: daños en 3D,
            neumáticos e informe en una sola recepción.
          </p>

          <fieldset className="login-roles">
            <legend>Entras como</legend>
            <div className="role-pills" role="group" aria-label="Rol">
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={role === r}
                  className="role-pill"
                  onClick={() => setRole(r)}
                >
                  {ROLE_META[r].title}
                </button>
              ))}
            </div>
            <p className="role-summary" aria-live="polite">
              {ROLE_META[role].summary}
            </p>
          </fieldset>

          {demoIsMain ? (
            <>
              {demoBlock}
              <span className="login-divider">o</span>
              {auth0Block}
            </>
          ) : (
            <>
              {auth0Block}
              {demoAllowed && <span className="login-divider">o</span>}
              {demoAllowed && demoBlock}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
