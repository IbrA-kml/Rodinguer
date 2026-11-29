/**
 * Sesión de RODI VISION: Auth0 (Universal Login) o modo demo por rol.
 *
 * Adaptado del `AuthContext` de la rama `feat/auth0-tigerdata` para que sea
 * compatible con su servidor: con Auth0 se envía `Authorization: Bearer`, en
 * modo demo la cabecera `x-demo-role` (el servidor la acepta con
 * `ALLOW_DEMO_AUTH=true`).
 */
import { Auth0Provider, useAuth0 } from '@auth0/auth0-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLE_META, isDemoPerson, isRole, makeDemoUser, primaryRole, type DemoPerson, type RodiUser, type UserRole } from './roles';

const env = import.meta.env;
const AUTH0_DOMAIN = env.VITE_AUTH0_DOMAIN ?? '';
const AUTH0_CLIENT_ID = env.VITE_AUTH0_CLIENT_ID ?? '';
const AUTH0_AUDIENCE = env.VITE_AUTH0_AUDIENCE || 'https://api.rodi-view-eps.app';
const CLAIM_NS = env.VITE_AUTH0_CLAIM_NAMESPACE || 'https://rodi-view-eps.app';
const API_BASE_URL = env.VITE_API_BASE_URL ?? '';

/** Auth0 necesita Web Crypto: HTTPS o localhost. Por IP en HTTP (móvil en la red local) no funciona. */
export const isSecureOrigin = typeof window !== 'undefined' && window.isSecureContext;

export const auth0Configured =
  Boolean(AUTH0_DOMAIN && AUTH0_CLIENT_ID) &&
  !AUTH0_DOMAIN.includes('your-tenant') &&
  !AUTH0_CLIENT_ID.includes('your_web_spa');

/** El modo demo está activo salvo que se desactive con VITE_ALLOW_DEMO=false. */
export const demoAllowed = env.VITE_ALLOW_DEMO !== 'false';

const DEMO_KEY = 'rodi.demoRole';
const DEMO_PERSON_KEY = 'rodi.demoPerson';

export interface AuthContextValue {
  user: RodiUser | null;
  isLoading: boolean;
  /** Auth0 está configurado y el origen lo permite. */
  canUseAuth0: boolean;
  /** Mensaje de error devuelto por Auth0 al volver del login. */
  error: string | null;
  loginWithAuth0: (opts: { role: UserRole; returnTo?: string; signup?: boolean; loginHint?: string }) => Promise<void>;
  loginDemo: (role: UserRole, person?: DemoPerson) => void;
  logout: () => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readDemoRole(): UserRole | null {
  try {
    const v = sessionStorage.getItem(DEMO_KEY);
    return isRole(v) ? v : null;
  } catch {
    return null;
  }
}

function readDemoPerson(): DemoPerson | null {
  try {
    const v = sessionStorage.getItem(DEMO_PERSON_KEY);
    return isDemoPerson(v) ? v : null;
  } catch {
    return null;
  }
}

/** Cabeceras demo: rol y, para un cliente con nombre, `x-demo-user`. */
function demoHeaders(user: RodiUser | null): Record<string, string> {
  if (!user) return {};
  return user.demoPerson
    ? { 'x-demo-role': user.role, 'x-demo-user': user.demoPerson }
    : { 'x-demo-role': user.role };
}

/** Sesión demo: se guarda en sessionStorage para sobrevivir a una recarga. */
function useDemoSession() {
  const [role, setRole] = useState<UserRole | null>(() => (demoAllowed ? readDemoRole() : null));
  const [person, setPerson] = useState<DemoPerson | null>(() => (demoAllowed ? readDemoPerson() : null));
  const start = useCallback((r: UserRole, p?: DemoPerson) => {
    if (!demoAllowed) return;
    const who = r === 'cliente' && p ? p : null;
    try {
      sessionStorage.setItem(DEMO_KEY, r);
      if (who) sessionStorage.setItem(DEMO_PERSON_KEY, who);
      else sessionStorage.removeItem(DEMO_PERSON_KEY);
    } catch {
      /* sin almacenamiento: la sesión dura hasta recargar */
    }
    setRole(r);
    setPerson(who);
  }, []);
  const end = useCallback(() => {
    try {
      sessionStorage.removeItem(DEMO_KEY);
      sessionStorage.removeItem(DEMO_PERSON_KEY);
    } catch {
      /* nada que limpiar */
    }
    setRole(null);
    setPerson(null);
  }, []);
  const user = useMemo(
    () => (role ? makeDemoUser(role, role === 'cliente' ? person ?? undefined : undefined) : null),
    [role, person],
  );
  return { user, start, end };
}

function makeApiFetch(getAuthHeaders: () => Promise<Record<string, string>>) {
  return async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    const isForm = typeof FormData !== 'undefined' && init.body instanceof FormData;
    if (!isForm && init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    for (const [k, v] of Object.entries(await getAuthHeaders())) headers.set(k, v);
    return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  };
}

/** Sin Auth0 (no configurado u origen sin HTTPS): solo modo demo. */
function DemoOnlyBridge({ children }: { children: ReactNode }) {
  const demo = useDemoSession();
  const value = useMemo<AuthContextValue>(() => {
    const getAuthHeaders = async (): Promise<Record<string, string>> => demoHeaders(demo.user);
    return {
      user: demo.user,
      isLoading: false,
      canUseAuth0: false,
      error: null,
      loginWithAuth0: async () => {
        throw new Error(isSecureOrigin ? 'AUTH0_NOT_CONFIGURED' : 'INSECURE_ORIGIN');
      },
      loginDemo: demo.start,
      logout: demo.end,
      getAuthHeaders,
      apiFetch: makeApiFetch(getAuthHeaders),
    };
  }, [demo.user, demo.start, demo.end]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function Auth0Bridge({ children }: { children: ReactNode }) {
  const auth0 = useAuth0();
  const demo = useDemoSession();

  const auth0User = useMemo<RodiUser | null>(() => {
    if (!auth0.isAuthenticated || !auth0.user) return null;
    const raw = auth0.user as Record<string, unknown>;
    const claimRoles = raw[`${CLAIM_NS}/roles`];
    const roles = (Array.isArray(claimRoles) ? claimRoles.map((r) => String(r).toLowerCase()).filter(isRole) : []);
    const finalRoles: UserRole[] = roles.length ? roles : ['cliente'];
    const role = primaryRole(finalRoles);
    const claimPerms = raw[`${CLAIM_NS}/permissions`];
    return {
      sub: String(auth0.user.sub ?? ''),
      name: String(auth0.user.name || auth0.user.nickname || 'Usuari Rodi'),
      email: String(auth0.user.email ?? ''),
      picture: auth0.user.picture,
      role,
      roles: finalRoles,
      permissions: Array.isArray(claimPerms) ? claimPerms.map(String) : ROLE_META[role].permissions,
      workshopId: raw[`${CLAIM_NS}/workshop_id`] ? String(raw[`${CLAIM_NS}/workshop_id`]) : null,
      isDemo: false,
    };
  }, [auth0.isAuthenticated, auth0.user]);

  const { getAccessTokenSilently, loginWithRedirect, logout: auth0Logout, isAuthenticated } = auth0;

  const value = useMemo<AuthContextValue>(() => {
    const getAuthHeaders = async (): Promise<Record<string, string>> => {
      if (auth0User) {
        const token = await getAccessTokenSilently({ authorizationParams: { audience: AUTH0_AUDIENCE } });
        return { Authorization: `Bearer ${token}` };
      }
      return demoHeaders(demo.user);
    };
    return {
      user: auth0User ?? demo.user,
      isLoading: auth0.isLoading,
      canUseAuth0: true,
      error: auth0.error?.message ?? null,
      loginWithAuth0: async ({ role, returnTo, signup, loginHint }) => {
        await loginWithRedirect({
          appState: { returnTo: returnTo ?? '/' },
          authorizationParams: {
            audience: AUTH0_AUDIENCE,
            screen_hint: signup ? 'signup' : undefined,
            login_hint: loginHint || undefined,
            role_hint: role,
          },
        });
      },
      loginDemo: demo.start,
      logout: () => {
        demo.end();
        if (isAuthenticated) auth0Logout({ logoutParams: { returnTo: window.location.origin } });
      },
      getAuthHeaders,
      apiFetch: makeApiFetch(getAuthHeaders),
    };
  }, [auth0User, demo.user, demo.start, demo.end, auth0.isLoading, auth0.error, getAccessTokenSilently, loginWithRedirect, auth0Logout, isAuthenticated]);

  // Al volver de Auth0: guarda el usuario en Tiger Data (tabla users) y deja constancia
  // del login (hypertable auth_audit_events). Una vez por usuario y pestaña; si la API
  // no responde, la sesión sigue igual.
  useEffect(() => {
    if (!auth0User) return;
    const key = `rodi.synced.${auth0User.sub}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      /* sin almacenamiento: se sincroniza en cada carga */
    }
    value
      .apiFetch('/api/auth/sync', {
        method: 'POST',
        body: JSON.stringify({
          email: auth0User.email || undefined,
          fullName: auth0User.name,
          avatarUrl: auth0User.picture || undefined,
          platform: 'web',
        }),
      })
      .then((r) => {
        if (r.ok) {
          try {
            sessionStorage.setItem(key, '1');
          } catch {
            /* nada */
          }
        }
      })
      .catch(() => {});
  }, [auth0User, value]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Debe ir dentro de <BrowserRouter>: al volver de Auth0 navega a la ruta de origen. */
export function RodiAuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  if (!auth0Configured || !isSecureOrigin) return <DemoOnlyBridge>{children}</DemoOnlyBridge>;
  return (
    <Auth0Provider
      domain={AUTH0_DOMAIN}
      clientId={AUTH0_CLIENT_ID}
      authorizationParams={{
        redirect_uri: window.location.origin,
        audience: AUTH0_AUDIENCE,
        scope: 'openid profile email',
      }}
      cacheLocation="localstorage"
      onRedirectCallback={(appState) => navigate(appState?.returnTo ?? '/', { replace: true })}
    >
      <Auth0Bridge>{children}</Auth0Bridge>
    </Auth0Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('Cal fer servir useAuth dins de RodiAuthProvider');
  return ctx;
}
