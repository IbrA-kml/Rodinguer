import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Auth0Provider, useAuth0 } from '@auth0/auth0-react';
import { ROLE_METADATA, type RodiUser, type UserRole } from '../types/auth';

const AUTH0_DOMAIN = import.meta.env.VITE_AUTH0_DOMAIN || '';
const AUTH0_CLIENT_ID = import.meta.env.VITE_AUTH0_CLIENT_ID || '';
const AUTH0_AUDIENCE = import.meta.env.VITE_AUTH0_AUDIENCE || 'https://api.rodi-view-eps.app';
const CLAIM_NAMESPACE = import.meta.env.VITE_AUTH0_CLAIM_NAMESPACE || 'https://rodi-view-eps.app';
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

export const isAuth0Ready = Boolean(
  AUTH0_DOMAIN &&
    AUTH0_CLIENT_ID &&
    !AUTH0_DOMAIN.includes('your-tenant') &&
    !AUTH0_CLIENT_ID.includes('your_web_spa')
);

interface AuthContextValue {
  user: RodiUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  auth0Configured: boolean;
  selectedRoleHint: UserRole;
  setSelectedRoleHint: (role: UserRole) => void;
  loginWithAuth0: (signup?: boolean) => Promise<void>;
  loginDemoRole: (role: UserRole) => void;
  logout: () => void;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolvePrimaryRole(roles: UserRole[]): UserRole {
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('mecanico')) return 'mecanico';
  return 'cliente';
}

function extractRolesFromClaim(raw: unknown, fallback: UserRole): UserRole[] {
  if (!Array.isArray(raw)) return [fallback];
  const valid = raw
    .map((r) => String(r).toLowerCase())
    .filter((r): r is UserRole => r === 'cliente' || r === 'mecanico' || r === 'admin');
  return valid.length > 0 ? valid : [fallback];
}

function AuthBridge({ children }: { children: React.ReactNode }) {
  const auth0 = useAuth0();
  const [selectedRoleHint, setSelectedRoleHint] = useState<UserRole>('cliente');
  const [demoUser, setDemoUser] = useState<RodiUser | null>(null);

  const auth0User: RodiUser | null = useMemo(() => {
    if (!isAuth0Ready || !auth0.isAuthenticated || !auth0.user) return null;
    const rawUser = auth0.user as Record<string, unknown>;
    const roles = extractRolesFromClaim(rawUser[`${CLAIM_NAMESPACE}/roles`], selectedRoleHint);
    const primaryRole = resolvePrimaryRole(roles);
    const permissions = Array.isArray(rawUser[`${CLAIM_NAMESPACE}/permissions`])
      ? (rawUser[`${CLAIM_NAMESPACE}/permissions`] as unknown[]).map(String)
      : ROLE_METADATA[primaryRole].permissions;

    return {
      sub: String(auth0.user.sub || ''),
      name: String(auth0.user.name || auth0.user.nickname || 'Usuario Rodi'),
      email: String(auth0.user.email || ''),
      picture: auth0.user.picture,
      role: primaryRole,
      roles,
      permissions,
      workshopId: rawUser[`${CLAIM_NAMESPACE}/workshop_id`]
        ? String(rawUser[`${CLAIM_NAMESPACE}/workshop_id`])
        : null,
      isDemo: false,
    };
  }, [auth0.isAuthenticated, auth0.user, selectedRoleHint]);

  const activeUser = auth0User || demoUser;

  const apiFetch = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers || {});
    headers.set('Content-Type', 'application/json');

    if (auth0User && isAuth0Ready) {
      const token = await auth0.getAccessTokenSilently({
        authorizationParams: { audience: AUTH0_AUDIENCE },
      });
      headers.set('Authorization', `Bearer ${token}`);
    } else if (demoUser) {
      headers.set('x-demo-role', demoUser.role);
    }

    return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  };

  // Sync user login to TigerData whenever a session is established
  useEffect(() => {
    if (!activeUser) return;
    apiFetch('/api/auth/sync', {
      method: 'POST',
      body: JSON.stringify({
        email: activeUser.email,
        fullName: activeUser.name,
        avatarUrl: activeUser.picture,
        platform: 'web',
      }),
    }).catch(() => {
      // Backend may be offline during isolated frontend preview
    });
  }, [activeUser?.sub, activeUser?.role]);

  const loginWithAuth0 = async (signup = false) => {
    if (!isAuth0Ready) {
      throw new Error('AUTH0_NOT_CONFIGURED');
    }
    await auth0.loginWithRedirect({
      authorizationParams: {
        audience: AUTH0_AUDIENCE,
        screen_hint: signup ? 'signup' : undefined,
        role_hint: selectedRoleHint,
      },
    });
  };

  const loginDemoRole = (role: UserRole) => {
    const meta = ROLE_METADATA[role];
    setDemoUser({
      sub: `auth0|rodi-${role}-001`,
      name: meta.demoName,
      email: meta.demoEmail,
      role,
      roles: [role],
      permissions: meta.permissions,
      workshopId: role === 'cliente' ? null : '11111111-1111-1111-1111-111111111101',
      isDemo: true,
    });
  };

  const logout = () => {
    setDemoUser(null);
    if (isAuth0Ready && auth0.isAuthenticated) {
      auth0.logout({ logoutParams: { returnTo: window.location.origin } });
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user: activeUser,
        isAuthenticated: Boolean(activeUser),
        isLoading: isAuth0Ready ? auth0.isLoading : false,
        auth0Configured: isAuth0Ready,
        selectedRoleHint,
        setSelectedRoleHint,
        loginWithAuth0,
        loginDemoRole,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function RodiAuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <Auth0Provider
      domain={isAuth0Ready ? AUTH0_DOMAIN : 'placeholder.auth0.com'}
      clientId={isAuth0Ready ? AUTH0_CLIENT_ID : 'placeholder_client_id'}
      authorizationParams={{
        redirect_uri: window.location.origin,
        audience: AUTH0_AUDIENCE,
        scope: 'openid profile email',
      }}
      cacheLocation="localstorage"
    >
      <AuthBridge>{children}</AuthBridge>
    </Auth0Provider>
  );
}

export function useRodiAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useRodiAuth must be used inside RodiAuthProvider');
  }
  return ctx;
}
