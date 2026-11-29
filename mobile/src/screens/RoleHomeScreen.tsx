import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRodiMobileAuth } from '../auth/AuthContext';
import { MOBILE_ROLE_META } from '../types/auth';
import { Video360CaptureCard } from '../components/Video360CaptureCard';
import { TirePhotoCaptureCard } from '../components/TirePhotoCaptureCard';

export const RoleHomeScreen: React.FC = () => {
  const { user, logout, apiFetch } = useRodiMobileAuth();
  const [agentMsg, setAgentMsg] = useState<string | null>(null);

  if (!user) return null;
  const meta = MOBILE_ROLE_META[user.role];

  const triggerAgentAction = async (toolName: string, cibaApproved = false) => {
    setAgentMsg('Validando permiso en Auth0 for AI Agents...');
    try {
      const res = await apiFetch('/api/ai-agent/invoke', {
        method: 'POST',
        body: JSON.stringify({ toolName, cibaApproved }),
      });
      const data = await res.json();
      setAgentMsg(data.message || data.reason || 'Respuesta recibida.');
    } catch {
      setAgentMsg(`Acción '${toolName}' lista para rol '${user.role}' (inicia server/ para conectar a TigerData).`);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>{user.name}</Text>
          <Text style={styles.email}>{user.email}</Text>
        </View>
        <View style={[styles.roleBadge, { borderColor: meta.color }]}>
          <Text style={[styles.roleBadgeText, { color: meta.color }]}>{meta.title}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Vehículo en TigerData — CUPRA Formentor VZ</Text>
        <Text style={styles.cardBody}>Delantero Izq: 1.4 mm (Crítico) • Delantero Der: 2.4 mm (Aviso)</Text>
        <Text style={styles.cardBody}>Trasero Izq: 5.2 mm (Óptimo) • Trasero Der: 5.1 mm (Óptimo)</Text>
      </View>

      <Video360CaptureCard />
      <TirePhotoCaptureCard />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Auth0 for AI Agents (`rodi-tire-advisor`)</Text>
        {user.role === 'cliente' && (
          <Pressable
            style={styles.actionBtn}
            onPress={() => triggerAgentAction('approve_tire_replacement', true)}
          >
            <Text style={styles.actionBtnText}>Aprobar sustitución vía Auth0 CIBA</Text>
          </Pressable>
        )}
        {user.role === 'mecanico' && (
          <Pressable
            style={styles.actionBtn}
            onPress={() => triggerAgentAction('analyze_sidewall_telemetry')}
          >
            <Text style={styles.actionBtnText}>Revisar alertas OCR del taller</Text>
          </Pressable>
        )}
        {user.role === 'admin' && (
          <Pressable
            style={styles.actionBtn}
            onPress={() => triggerAgentAction('query_workshop_analytics')}
          >
            <Text style={styles.actionBtnText}>Consultar métricas TimescaleDB Toolkit</Text>
          </Pressable>
        )}
        {agentMsg && <Text style={styles.agentResponse}>{agentMsg}</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Permisos RBAC activos</Text>
        <Text style={styles.perms}>{user.permissions.join('  •  ')}</Text>
      </View>

      <Pressable style={styles.logoutBtn} onPress={logout}>
        <Text style={styles.logoutBtnText}>Cerrar sesión</Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: '#0b0f17',
    padding: 22,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  greeting: {
    color: '#f8fafc',
    fontSize: 20,
    fontWeight: '800',
  },
  email: {
    color: '#94a3b8',
    fontSize: 13,
  },
  roleBadge: {
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  roleBadgeText: {
    fontWeight: '700',
    fontSize: 13,
  },
  card: {
    backgroundColor: '#111827',
    borderColor: '#1f2937',
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  cardTitle: {
    color: '#f1f5f9',
    fontWeight: '700',
    fontSize: 15,
  },
  cardBody: {
    color: '#cbd5e1',
    fontSize: 13,
  },
  actionBtn: {
    backgroundColor: '#dc2626',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  actionBtnText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  agentResponse: {
    color: '#7dd3fc',
    fontSize: 13,
    marginTop: 4,
  },
  perms: {
    color: '#93c5fd',
    fontSize: 12,
    lineHeight: 18,
  },
  logoutBtn: {
    borderWidth: 1,
    borderColor: '#ef4444',
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutBtnText: {
    color: '#fca5a5',
    fontWeight: '700',
  },
});
