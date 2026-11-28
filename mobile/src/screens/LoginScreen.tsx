import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRodiMobileAuth } from '../auth/AuthContext';
import { MOBILE_ROLE_META, type UserRole } from '../types/auth';

export const LoginScreen: React.FC = () => {
  const {
    auth0Configured,
    selectedRole,
    setSelectedRole,
    loginWithAuth0,
    loginDemo,
  } = useRodiMobileAuth();
  const [notice, setNotice] = useState<string | null>(null);

  const meta = MOBILE_ROLE_META[selectedRole];

  const handleAuth0Press = async () => {
    setNotice(null);
    try {
      await loginWithAuth0();
    } catch {
      setNotice(
        'Configura EXPO_PUBLIC_AUTH0_DOMAIN y EXPO_PUBLIC_AUTH0_CLIENT_ID en mobile/.env (o entra en Modo Demo).'
      );
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.brandBadge}>
        <Text style={styles.brandText}>RODI VIEW EPS</Text>
      </View>

      <Text style={styles.title}>Login Móvil ({Platform.OS === 'ios' ? 'iOS' : 'Android'})</Text>
      <Text style={styles.subtitle}>
        Autenticación nativa con Auth0 Universal Login + RBAC (Cliente, Mecánico, Admin) sincronizada con TigerData.
      </Text>

      <View style={styles.statusPill}>
        <Text style={styles.statusText}>
          {auth0Configured ? 'Auth0 Nativo Activo' : 'Auth0 pendiente de .env • Modo Demo listo'}
        </Text>
      </View>

      <View style={styles.rolesStack}>
        {(['cliente', 'mecanico', 'admin'] as UserRole[]).map((role) => {
          const item = MOBILE_ROLE_META[role];
          const active = selectedRole === role;
          return (
            <Pressable
              key={role}
              style={[
                styles.roleCard,
                active && { borderColor: item.color, backgroundColor: '#162033' },
              ]}
              onPress={() => setSelectedRole(role)}
            >
              <Text style={[styles.roleTitle, { color: item.color }]}>{item.title}</Text>
              <Text style={styles.roleSubtitle}>{item.subtitle}</Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable style={styles.primaryButton} onPress={handleAuth0Press}>
        <Text style={styles.primaryButtonText}>Iniciar sesión con Auth0 ({meta.title})</Text>
      </Pressable>

      {notice && (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      )}

      <Pressable style={styles.demoButton} onPress={() => loginDemo(selectedRole)}>
        <Text style={styles.demoButtonText}>Entrar en Modo Demo ({meta.title})</Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: '#0b0f17',
    padding: 24,
    justifyContent: 'center',
    gap: 16,
  },
  brandBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#dc2626',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  brandText: {
    color: '#ffffff',
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: {
    color: '#f8fafc',
    fontSize: 26,
    fontWeight: '800',
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 14,
    lineHeight: 20,
  },
  statusPill: {
    alignSelf: 'flex-start',
    borderColor: '#38bdf8',
    borderWidth: 1,
    backgroundColor: 'rgba(56,189,248,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusText: {
    color: '#7dd3fc',
    fontSize: 12,
    fontWeight: '600',
  },
  rolesStack: {
    gap: 10,
  },
  roleCard: {
    backgroundColor: '#111827',
    borderWidth: 1.5,
    borderColor: '#1f2937',
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  roleTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  roleSubtitle: {
    color: '#cbd5e1',
    fontSize: 13,
  },
  primaryButton: {
    backgroundColor: '#dc2626',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  demoButton: {
    backgroundColor: 'rgba(34,197,94,0.15)',
    borderWidth: 1,
    borderColor: '#22c55e',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  demoButtonText: {
    color: '#86efac',
    fontSize: 14,
    fontWeight: '700',
  },
  noticeBox: {
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderColor: '#f59e0b',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  noticeText: {
    color: '#fde68a',
    fontSize: 13,
  },
});
