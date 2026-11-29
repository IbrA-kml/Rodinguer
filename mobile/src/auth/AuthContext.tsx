import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { Auth0Provider, useAuth0 } from 'react-native-auth0';
import { MOBILE_ROLE_META, type MobileUser, type UserRole } from '../types/auth';

const AUTH0_DOMAIN = process.env.EXPO_PUBLIC_AUTH0_DOMAIN || '';
const AUTH0_CLIENT_ID = process.env.EXPO_PUBLIC_AUTH0_CLIENT_ID || '';
const AUTH0_AUDIENCE = process.env.EXPO_PUBLIC_AUTH0_AUDIENCE || 'https://api.rodi-view-eps.app';
const CLAIM_NAMESPACE = process.env.EXPO_PUBLIC_AUTH0_CLAIM_NAMESPACE || 'https://rodi-view-eps.app';
const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:4000';

export const isMobileAuth0Ready = Boolean(
  AUTH0_DOMAIN &&
    AUTH0_CLIENT_ID &&
    !AUTH0_DOMAIN.includes('your-tenant') &&
    !AUTH0_CLIENT_ID.includes('your_native_mobile')
);

interface MobileAuthContextValue {
  user: MobileUser | null;
  isLoading: boolean;
  auth0Configured: boolean;
  selectedRole: UserRole;
  setSelectedRole: (role: UserRole) => void;
  loginWithAuth0: () => Promise<void>;
  loginDemo: (role: UserRole) => void;
  logout: () => Promise<void>;
  getAuthHeaders: () => Promise<Record<string, string>>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

function resolvePrimaryRole(roles: UserRole[]): UserRole {
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('mecanico')) return 'mecanico';
  return 'cliente';
}

function extractRoles(raw: unknown, fallback: UserRole): UserRole[] {
  if (!Array.isArray(raw)) return [fallback];
  const valid = raw
    .map((r) => String(r).toLowerCase())
    .filter((r): r is UserRole => r === 'cliente' || r === 'mecanico' || r === 'admin');
  return valid.length > 0 ? valid : [fallback];
}

function MobileAuthBridge({ children }: { children: React.ReactNode }) {
  const auth0 = useAuth0();
  const [selectedRole, setSelectedRole] = useState<UserRole>('cliente');
  const [demoUser, setDemoUser] = useState<MobileUser | null>(null);

  const auth0User: MobileUser | null = useMemo(() => {
    if (!isMobileAuth0Ready || !auth0.user) return null;
    const raw = auth0.user as unknown as Record<string, unknown>;
    const roles = extractRoles(raw[`${CLAIM_NAMESPACE}/roles`], selectedRole);
    const primaryRole = resolvePrimaryRole(roles);
    const permissions = Array.isArray(raw[`${CLAIM_NAMESPACE}/permissions`])
      ? (raw[`${CLAIM_NAMESPACE}/permissions`] as unknown[]).map(String)
      : MOBILE_ROLE_META[primaryRole].permissions;

    return {
      sub: String(auth0.user.sub || ''),
      name: String(auth0.user.name || auth0.user.nickname || 'Usuario Rodi'),
      email: String(auth0.user.email || ''),
      role: primaryRole,
      roles,
      permissions,
      isDemo: false,
    };
  }, [auth0.user, selectedRole]);

  const activeUser = auth0User || demoUser;

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    if (auth0User && isMobileAuth0Ready) {
      const credentials = await auth0.getCredentials();
      if (credentials?.accessToken) {
        return { Authorization: `Bearer ${credentials.accessToken}` };
      }
    } else if (demoUser) {
      return { 'x-demo-role': demoUser.role };
    }
    return {};
  };

  const apiFetch = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
    const authHeaders = await getAuthHeaders();
    const headers: Record<string, string> = {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...authHeaders,
      ...((init.headers as Record<string, string>) || {}),
    };

    return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  };

  useEffect(() => {
    if (!activeUser) return;
    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    apiFetch('/api/auth/sync', {
      method: 'POST',
      body: JSON.stringify({
        email: activeUser.email,
        fullName: activeUser.name,
        platform,
      }),
    }).catch(() => {
      // API server optional during UI preview
    });
  }, [activeUser?.sub, activeUser?.role]);

  const loginWithAuth0 = async () => {
    if (!isMobileAuth0Ready) {
      throw new Error('AUTH0_NOT_CONFIGURED');
    }
    await auth0.authorize(
      {
        scope: 'openid profile email offline_access',
        audience: AUTH0_AUDIENCE,
      },
      { customScheme: 'rodiview' }
    );
  };

  const loginDemo = (role: UserRole) => {
    const meta = MOBILE_ROLE_META[role];
    setDemoUser({
      sub: `auth0|rodi-${role}-001`,
      name: meta.demoName,
      email: meta.demoEmail,
      role,
      roles: [role],
      permissions: meta.permissions,
      isDemo: true,
    });
  };

  const logout = async () => {
    setDemoUser(null);
    if (isMobileAuth0Ready && auth0.user) {
      await auth0.clearSession({}, { customScheme: 'rodiview' });
    }
  };

  return (
    <MobileAuthContext.Provider
      value={{
        user: activeUser,
        isLoading: isMobileAuth0Ready ? auth0.isLoading : false,
        auth0Configured: isMobileAuth0Ready,
        selectedRole,
        setSelectedRole,
        loginWithAuth0,
        loginDemo,
        logout,
        getAuthHeaders,
        apiFetch,
      }}
    >
      {children}
    </MobileAuthContext.Provider>
  );
}

export function RodiMobileAuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <Auth0Provider
      domain={isMobileAuth0Ready ? AUTH0_DOMAIN : 'placeholder.auth0.com'}
      clientId={isMobileAuth0Ready ? AUTH0_CLIENT_ID : 'placeholder_client_id'}
    >
      <MobileAuthBridge>{children}</MobileAuthBridge>
    </Auth0Provider>
  );
}

export function useRodiMobileAuth(): MobileAuthContextValue {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) {
    throw new Error('useRodiMobileAuth must be used inside RodiMobileAuthProvider');
  }
  return ctx;
}
