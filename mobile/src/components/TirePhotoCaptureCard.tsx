import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRodiMobileAuth } from '../auth/AuthContext';

type TirePosition = 'front_left' | 'front_right' | 'rear_left' | 'rear_right';

interface MobileTirePhoto {
  photo_id: string;
  tire_position: TirePosition;
  license_plate: string | null;
  status: string;
}

const POSITIONS: Array<{ key: TirePosition; label: string }> = [
  { key: 'front_left', label: 'Del. Izq' },
  { key: 'front_right', label: 'Del. Der' },
  { key: 'rear_left', label: 'Tras. Izq' },
  { key: 'rear_right', label: 'Tras. Der' },
];

export const TirePhotoCaptureCard: React.FC = () => {
  const { apiFetch } = useRodiMobileAuth();
  const [position, setPosition] = useState<TirePosition>('front_left');
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [photos, setPhotos] = useState<MobileTirePhoto[]>([]);

  const loadPhotos = async () => {
    try {
      const res = await apiFetch('/api/tire-photos');
      if (res.ok) {
        const data = await res.json();
        setPhotos(Array.isArray(data.photos) ? data.photos.slice(0, 4) : []);
      }
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    loadPhotos();
  }, []);

  const uploadPhoto = async (
    asset: ImagePicker.ImagePickerAsset,
    captureMode: 'camera_capture' | 'upload_file'
  ) => {
    setUploading(true);
    setStatusMsg('Publicando foto de la rueda...');
    try {
      const form = new FormData();
      form.append('photo', {
        uri: asset.uri,
        name: asset.fileName || `rueda-${position}-${Date.now()}.jpg`,
        type: asset.mimeType || 'image/jpeg',
      } as unknown as Blob);
      form.append('licensePlate', '4821-MTR');
      form.append('tirePosition', position);
      form.append('photoKind', 'sidewall');
      form.append('captureMode', captureMode);
      form.append('platform', Platform.OS === 'ios' ? 'ios' : 'android');

      const res = await apiFetch('/api/tire-photos', { method: 'POST', body: form });
      const data = await res.json();
      if (res.ok) {
        setStatusMsg(`Foto publicada (${position}).`);
        await loadPhotos();
      } else {
        setStatusMsg(data.message || 'Error publicando foto.');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error de conexión.');
    } finally {
      setUploading(false);
    }
  };

  const handleCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setStatusMsg('Permiso de cámara denegado.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (!result.canceled && result.assets[0]) {
      await uploadPhoto(result.assets[0], 'camera_capture');
    }
  };

  const handleGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setStatusMsg('Permiso de galería denegado.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (!result.canceled && result.assets[0]) {
      await uploadPhoto(result.assets[0], 'upload_file');
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Publicar Foto de la Rueda</Text>
      <View style={styles.posRow}>
        {POSITIONS.map((p) => (
          <Pressable
            key={p.key}
            style={[styles.posChip, position === p.key && styles.posChipActive]}
            onPress={() => setPosition(p.key)}
          >
            <Text style={styles.posText}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.row}>
        <Pressable
          style={[styles.primaryBtn, uploading && styles.disabled]}
          disabled={uploading}
          onPress={handleCamera}
        >
          <Text style={styles.btnText}>Hacer foto</Text>
        </Pressable>
        <Pressable
          style={[styles.secondaryBtn, uploading && styles.disabled]}
          disabled={uploading}
          onPress={handleGallery}
        >
          <Text style={styles.secondaryText}>Subir foto</Text>
        </Pressable>
      </View>

      {uploading && <ActivityIndicator color="#dc2626" />}
      {statusMsg && <Text style={styles.status}>{statusMsg}</Text>}
      {photos.length > 0 && (
        <Text style={styles.count}>Fotos publicadas: {photos.length}</Text>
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
  title: { color: '#f1f5f9', fontWeight: '700', fontSize: 15 },
  posRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  posChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#0b0f17',
    borderWidth: 1,
    borderColor: '#334155',
  },
  posChipActive: { borderColor: '#dc2626', backgroundColor: 'rgba(220,38,38,0.2)' },
  posText: { color: '#e2e8f0', fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10 },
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
  disabled: { opacity: 0.6 },
  btnText: { color: '#ffffff', fontWeight: '700' },
  secondaryText: { color: '#e2e8f0', fontWeight: '700' },
  status: { color: '#7dd3fc', fontSize: 12 },
  count: { color: '#94a3b8', fontSize: 12 },
});
