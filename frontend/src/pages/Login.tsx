import { Car, FlaskConical, LogIn } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { demoAllowed, isSecureOrigin, useAuth } from '@/auth/AuthContext';
import { SessionLoading } from '@/auth/SessionLoading';
import { Button } from '@/components/Button';

/**
 * Acceso con Auth0 (Universal Login: email y contraseña o Google) o modo demo.
 * El formulario de ID de operario y PIN no se validaba en ningún sitio (el PIN se
 * descartaba y el ID llegaba a Auth0 como si fuera un email), así que se ha quitado:
 * la identidad y el rol (cliente / mecánico / admin) los da Auth0.
 */
export default function Login() {
  const { user, isLoading, canUseAuth0, error: auth0Error, loginWithAuth0, loginDemo } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState<'login' | 'signup' | null>(null);

  if (isLoading) return <SessionLoading />;
  if (user) return <Navigate to={from} replace />;

  const go = async (signup: boolean) => {
    setFormError(null);
    setSending(signup ? 'signup' : 'login');
    try {
      await loginWithAuth0({ role: 'mecanico', returnTo: from, signup });
    } catch {
      setSending(null);
      setFormError('No se ha podido abrir el inicio de sesión. Inténtalo de nuevo.');
    }
  };

  const unavailable = !canUseAuth0
    ? isSecureOrigin
      ? 'El inicio de sesión con cuenta no está configurado en este entorno. Usa el acceso demo.'
      : 'El inicio de sesión con cuenta necesita HTTPS o localhost. Desde aquí solo está el acceso demo.'
    : null;
  const shownError = formError ?? (auth0Error ? `No se ha podido iniciar sesión: ${auth0Error}` : null);

  return (
    <div className="login">
      <main className="login-panel">
        <div className="login-body">
          <img className="login-logo" src="/rodi-assets/rodilogo.png" alt="Rodi Motor Services" width={653} height={470} />

          <div className="login-intro">
            <h1>Acceso a Rodi Vision</h1>
            <p>Taller y clientes: entra con tu cuenta Rodi, con email y contraseña o Google.</p>
          </div>

          <div className="login-form">
            {(shownError || unavailable) && (
              <p className="form-error" role="alert">
                {shownError ?? unavailable}
              </p>
            )}

            <Button
              variant="primary"
              size="lg"
              block
              icon={<LogIn />}
              loading={sending === 'login'}
              disabled={!canUseAuth0 || sending !== null}
              className="login-submit"
              onClick={() => go(false)}
            >
              Iniciar sesión
            </Button>
            <Button
              variant="ghost"
              size="md"
              block
              loading={sending === 'signup'}
              disabled={!canUseAuth0 || sending !== null}
              onClick={() => go(true)}
            >
              Crear cuenta
            </Button>
          </div>

          {demoAllowed && (
            <div className="login-demo">
              <span className="login-divider">O</span>
              <div className="login-demo-row">
                <Button variant="secondary" size="lg" block icon={<FlaskConical />} onClick={() => loginDemo('mecanico')}>
                  Demo taller
                </Button>
                <Button variant="secondary" size="lg" block icon={<Car />} onClick={() => loginDemo('cliente')}>
                  Demo cliente
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>

      <aside className="login-side" aria-label="RODI VISION">
        <span className="login-side-mark" aria-hidden />
        <p className="login-side-statement">
          Daños, neumáticos e informe del vehículo en una sola recepción.
        </p>
        <p className="login-side-foot">RODI VISION · Rodi Motor Services</p>
      </aside>
    </div>
  );
}
