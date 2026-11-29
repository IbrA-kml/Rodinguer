import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRodiMobileAuth } from '../auth/AuthContext';

interface MobileVideo360Job {
  job_id: string;
  license_plate: string | null;
  original_filename: string;
  status: string;
  duration_seconds: number | null;
}

export const Video360CaptureCard: React.FC = () => {
  const { apiFetch } = useRodiMobileAuth();
  const [licensePlate, setLicensePlate] = useState('4821-MTR');
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [jobs, setJobs] = useState<MobileVideo360Job[]>([]);

  const loadJobs = async () => {
    try {
      const res = await apiFetch('/api/videos-360');
      if (res.ok) {
        const data = await res.json();
        setJobs(Array.isArray(data.jobs) ? data.jobs.slice(0, 5) : []);
      }
    } catch {
      // API optional during offline preview
    }
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const uploadAsset = async (
    asset: ImagePicker.ImagePickerAsset,
    captureMode: 'record_360' | 'upload_file'
  ) => {
    setUploading(true);
    setStatusMsg('Subiendo vídeo 360° al servidor y encolando en TigerData...');
    try {
      const filename =
        asset.fileName || `rodi-360-${licensePlate || 'vehiculo'}-${Date.now()}.mp4`;
      const mimeType = asset.mimeType || 'video/mp4';

      const form = new FormData();
      form.append('video', {
        uri: asset.uri,
        name: filename,
        type: mimeType,
      } as unknown as Blob);
      form.append('licensePlate', licensePlate.trim() || '4821-MTR');
      form.append('captureMode', captureMode);
      form.append('platform', Platform.OS === 'ios' ? 'ios' : 'android');
      if (asset.duration) {
        form.append('durationSeconds', String(Math.round(asset.duration / 1000)));
      }

      const res = await apiFetch('/api/videos-360', {
        method: 'POST',
        body: form,
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(
          `Vídeo 360° encolado (job: ${String(json.job?.job_id || '').slice(0, 8)}…). Listo para la IA rodi_damage.`
        );
        await loadJobs();
      } else {
        setStatusMsg(json.message || 'Error subiendo el vídeo 360°.');
      }
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'No se pudo conectar con la API para subir el vídeo.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRecord360 = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setStatusMsg('Necesitamos permiso de cámara para grabar el vídeo 360°.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: 60,
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      await uploadAsset(result.assets[0], 'record_360');
    }
  };

  const handlePickVideo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setStatusMsg('Necesitamos permiso de galería para seleccionar un vídeo 360°.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      await uploadAsset(result.assets[0], 'upload_file');
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Vídeo 360° del Vehículo (Cola IA)</Text>
      <Text style={styles.subtitle}>
        Graba una vuelta 360° alrededor del coche o sube un vídeo existente. Quedará encolado en
        TigerData para la IA `rodi_damage` (`ficha.json`).
      </Text>

      <TextInput
        style={styles.input}
        value={licensePlate}
        onChangeText={(t) => setLicensePlate(t.toUpperCase())}
        placeholder="Matrícula (ej. 4821-MTR)"
        placeholderTextColor="#64748b"
      />

      <View style={styles.row}>
        <Pressable
          style={[styles.primaryBtn, uploading && styles.disabledBtn]}
          disabled={uploading}
          onPress={handleRecord360}
        >
          <Text style={styles.btnText}>Grabar 360°</Text>
        </Pressable>

        <Pressable
          style={[styles.secondaryBtn, uploading && styles.disabledBtn]}
          disabled={uploading}
          onPress={handlePickVideo}
        >
          <Text style={styles.secondaryBtnText}>Subir vídeo</Text>
        </Pressable>
      </View>

      {uploading && <ActivityIndicator color="#dc2626" style={{ marginTop: 6 }} />}
      {statusMsg && <Text style={styles.statusText}>{statusMsg}</Text>}

      {jobs.length > 0 && (
        <View style={styles.jobsList}>
          <Text style={styles.jobsTitle}>Últimos vídeos en cola ({jobs.length})</Text>
          {jobs.map((j) => (
            <View key={j.job_id} style={styles.jobRow}>
              <Text style={styles.jobPlate}>{j.license_plate || 'Vehículo'}</Text>
              <Text style={styles.jobStatus}>{j.status === 'queued' ? 'En cola IA' : j.status}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderColor: '#1f2937',
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  title: {
    color: '#f1f5f9',
    fontWeight: '700',
    fontSize: 15,
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 12,
    lineHeight: 18,
  },
  input: {
    backgroundColor: '#0b0f17',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 10,
    color: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#dc2626',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#1e293b',
    borderColor: '#475569',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  btnText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  secondaryBtnText: {
    color: '#e2e8f0',
    fontWeight: '700',
  },
  statusText: {
    color: '#7dd3fc',
    fontSize: 12,
    lineHeight: 17,
  },
  jobsList: {
    borderTopColor: '#1f2937',
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 6,
  },
  jobsTitle: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '700',
  },
  jobRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#0b0f17',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  jobPlate: {
    color: '#f8fafc',
    fontWeight: '600',
    fontSize: 12,
  },
  jobStatus: {
    color: '#fcd34d',
    fontWeight: '700',
    fontSize: 12,
  },
});
