import { Car, FlaskConical, LogIn } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { demoAllowed, isSecureOrigin, useAuth } from '@/auth/AuthContext';
import { DEMO_PEOPLE } from '@/auth/roles';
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
      setFormError('No s’ha pogut obrir l’inici de sessió. Torna-ho a provar.');
    }
  };

  const unavailable = !canUseAuth0
    ? isSecureOrigin
      ? 'L’inici de sessió amb compte no està configurat en aquest entorn. Fes servir l’accés de demostració.'
      : 'L’inici de sessió amb compte requereix HTTPS o localhost. Aquí només hi ha l’accés de demostració.'
    : null;
  const shownError = formError ?? (auth0Error ? `No s’ha pogut iniciar la sessió: ${auth0Error}` : null);

  return (
    <div className="login">
      <main className="login-panel">
        <div className="login-body">
          <img className="login-logo" src="/rodi-assets/rodilogo.png" alt="Rodi Motor Services" width={653} height={470} />

          <div className="login-intro">
            <h1>Accés a Rodi Vision</h1>
            <p>Taller i clients. Entra amb el compte Rodi, amb correu i contrasenya o amb Google.</p>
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
              Inicia la sessió
            </Button>
            <Button
              variant="ghost"
              size="md"
              block
              loading={sending === 'signup'}
              disabled={!canUseAuth0 || sending !== null}
              onClick={() => go(true)}
            >
              Crea un compte
            </Button>
          </div>

          {demoAllowed && (
            <div className="login-demo">
              <span className="login-divider">O</span>
              <div className="login-demo-row">
                <Button className="login-demo-wide" variant="secondary" size="lg" block icon={<FlaskConical />} onClick={() => loginDemo('mecanico')}>
                  Demostració del taller
                </Button>
                <Button variant="secondary" size="lg" block icon={<Car />} onClick={() => loginDemo('cliente', 'jordi')}>
                  <span className="login-demo-client">
                    <strong>{DEMO_PEOPLE.jordi.name}</strong>
                    <small>{DEMO_PEOPLE.jordi.car}</small>
                  </span>
                </Button>
                <Button variant="secondary" size="lg" block icon={<Car />} onClick={() => loginDemo('cliente', 'angel')}>
                  <span className="login-demo-client">
                    <strong>{DEMO_PEOPLE.angel.name}</strong>
                    <small>{DEMO_PEOPLE.angel.car}</small>
                  </span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>

      <aside className="login-side" aria-label="RODI VISION">
        <span className="login-side-mark" aria-hidden />
        <p className="login-side-statement">
          Danys, pneumàtics i informe del vehicle en una sola recepció.
        </p>
        <p className="login-side-foot">RODI VISION · Rodi Motor Services</p>
      </aside>
    </div>
  );
}
