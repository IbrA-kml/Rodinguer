import { Eye, EyeOff, FlaskConical, UserRound } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { demoAllowed, useAuth } from '@/auth/AuthContext';
import { SessionLoading } from '@/auth/SessionLoading';
import { Button } from '@/components/Button';

type FieldErrors = { operator?: string; pin?: string };

export default function Login() {
  const { user, isLoading, canUseAuth0, error: auth0Error, loginWithAuth0, loginDemo } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [operator, setOperator] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const operatorRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  if (isLoading) return <SessionLoading />;
  if (user) return <Navigate to={from} replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next: FieldErrors = {};
    if (!operator.trim()) next.operator = 'Escribe tu ID de operario o de taller.';
    if (!pin) next.pin = 'Escribe tu PIN o contraseña.';
    setErrors(next);
    setFormError(null);
    if (next.operator) return operatorRef.current?.focus();
    if (next.pin) return pinRef.current?.focus();

    // No hay backend que valide ID y PIN: con Auth0 configurado se continúa en su
    // pantalla segura; sin Auth0, se dice claramente y se ofrece el acceso demo.
    if (!canUseAuth0) {
      setFormError(
        'El acceso con ID y PIN todavía no está conectado en este entorno. Usa el acceso rápido demo para entrar.',
      );
      return;
    }
    setSending(true);
    try {
      await loginWithAuth0({ role: 'mecanico', returnTo: from, loginHint: operator.trim() });
    } catch {
      setSending(false);
      setFormError('No se ha podido abrir el inicio de sesión. Inténtalo de nuevo.');
    }
  };

  const shownError = formError ?? (auth0Error ? `No se ha podido iniciar sesión: ${auth0Error}` : null);

  return (
    <div className="login">
      <main className="login-panel">
        <div className="login-body">
          <img className="login-logo" src="/rodi-assets/rodilogo.png" alt="Rodi Motor Services" width={653} height={470} />

          <div className="login-intro">
            <h1>Acceso al taller</h1>
            <p>Entra con tu ID de operario para empezar la recepción del vehículo.</p>
          </div>

          <form className="login-form" onSubmit={onSubmit} noValidate>
            <div className="login-field">
              <label htmlFor="login-operator">ID Operario / Taller</label>
              <div className={`pill-input${errors.operator ? ' has-error' : ''}`}>
                <input
                  ref={operatorRef}
                  id="login-operator"
                  name="operator"
                  autoComplete="username"
                  placeholder="p. ej. OP-0142"
                  value={operator}
                  onChange={(e) => setOperator(e.target.value)}
                  aria-invalid={Boolean(errors.operator)}
                  aria-describedby={errors.operator ? 'login-operator-error' : undefined}
                />
                <UserRound className="pill-icon" aria-hidden />
              </div>
              {errors.operator && (
                <p className="field-error" id="login-operator-error">
                  {errors.operator}
                </p>
              )}
            </div>

            <div className="login-field">
              <label htmlFor="login-pin">PIN o Contraseña</label>
              <div className={`pill-input${errors.pin ? ' has-error' : ''}`}>
                <input
                  ref={pinRef}
                  id="login-pin"
                  name="pin"
                  type={showPin ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  aria-invalid={Boolean(errors.pin)}
                  aria-describedby={errors.pin ? 'login-pin-error' : undefined}
                />
                <button
                  type="button"
                  className="pill-toggle"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                  aria-pressed={showPin}
                >
                  {showPin ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </button>
              </div>
              {errors.pin && (
                <p className="field-error" id="login-pin-error">
                  {errors.pin}
                </p>
              )}
            </div>

            {shownError && (
              <p className="form-error" role="alert">
                {shownError}
              </p>
            )}

            <Button type="submit" variant="primary" size="lg" block loading={sending} className="login-submit">
              Iniciar sesión
            </Button>
          </form>

          {demoAllowed && (
            <div className="login-demo">
              <span className="login-divider">O</span>
              <Button
                variant="secondary"
                size="lg"
                block
                icon={<FlaskConical />}
                onClick={() => loginDemo('mecanico')}
              >
                Acceso rápido Demo
              </Button>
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
