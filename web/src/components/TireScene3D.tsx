import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface TireScene3DProps {
  healthStatus?: 'optimal' | 'warning' | 'critical';
  treadMm?: number;
  label?: string;
}

const STATUS_COLORS = {
  optimal: 0x22c55e,
  warning: 0xf59e0b,
  critical: 0xef4444,
};

/**
 * Interactive Three.js 3D Tire & Laser Scan Visualizer for Rodi View EPS.
 * Supports pointer drag rotation and real-time health status color feedback.
 */
export const TireScene3D: React.FC<TireScene3DProps> = ({
  healthStatus = 'optimal',
  treadMm = 5.2,
  label = 'Rodi Vision 3D',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const statusColorRef = useRef<number>(STATUS_COLORS[healthStatus]);
  const [webglError, setWebglError] = React.useState(false);

  useEffect(() => {
    statusColorRef.current = STATUS_COLORS[healthStatus];
  }, [healthStatus]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 460;
    const height = container.clientHeight || 360;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError(true);
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.55, 4.3);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Studio automotive lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x38bdf8, 2.2, 12);
    rimLight.position.set(-3.5, 2, -2);
    scene.add(rimLight);

    const statusGlowLight = new THREE.PointLight(statusColorRef.current, 2.8, 8);
    statusGlowLight.position.set(0, -1.8, 2.2);
    scene.add(statusGlowLight);

    // Tire Group
    const wheelGroup = new THREE.Group();
    wheelGroup.rotation.y = 0.45;
    scene.add(wheelGroup);

    // 1. Main Rubber Tire Body
    const tireGeom = new THREE.TorusGeometry(1.18, 0.42, 32, 64);
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x15181e,
      roughness: 0.78,
      metalness: 0.1,
    });
    const tireMesh = new THREE.Mesh(tireGeom, tireMat);
    wheelGroup.add(tireMesh);

    // 2. Procedural Tread Blocks around circumference
    const treadBlockGeom = new THREE.BoxGeometry(0.14, 0.08, 0.74);
    const treadMat = new THREE.MeshStandardMaterial({
      color: 0x1f242d,
      roughness: 0.85,
      metalness: 0.08,
    });
    const treadCount = 36;
    for (let i = 0; i < treadCount; i++) {
      const angle = (i / treadCount) * Math.PI * 2;
      const block = new THREE.Mesh(treadBlockGeom, treadMat);
      const radius = 1.58;
      block.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
      block.rotation.z = angle + Math.PI / 2;
      wheelGroup.add(block);
    }

    // 3. Alloy Rim Barrel & Lip
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xd4d8e1,
      roughness: 0.22,
      metalness: 0.9,
    });
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.06, 16, 48), rimMat);
    rimRing.position.z = 0.22;
    wheelGroup.add(rimRing);

    const rimInner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.82, 0.5, 40, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x2a303c,
        roughness: 0.35,
        metalness: 0.8,
        side: THREE.DoubleSide,
      })
    );
    rimInner.rotation.x = Math.PI / 2;
    wheelGroup.add(rimInner);

    // 4. 5 Twin-Spoke Sport Alloy Spokes
    const spokeGeom = new THREE.BoxGeometry(0.11, 0.78, 0.08);
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeom, rimMat);
      spoke.position.set(Math.cos(angle) * 0.42, Math.sin(angle) * 0.42, 0.16);
      spoke.rotation.z = angle - Math.PI / 2;
      wheelGroup.add(spoke);
    }

    // Center Hub Cap (Rodi Crimson)
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.5 })
    );
    hub.rotation.x = Math.PI / 2;
    hub.position.z = 0.18;
    wheelGroup.add(hub);

    // 5. Brake Disc & Caliper
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 0.05, 36),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.85 })
    );
    rotor.rotation.x = Math.PI / 2;
    rotor.position.z = -0.02;
    wheelGroup.add(rotor);

    // 6. Holographic Rodi Vision Laser Scan Ring
    const scanRingMat = new THREE.MeshBasicMaterial({
      color: statusColorRef.current,
      transparent: true,
      opacity: 0.65,
    });
    const scanRing = new THREE.Mesh(new THREE.TorusGeometry(1.74, 0.018, 12, 72), scanRingMat);
    scene.add(scanRing);

    // Drag interaction
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      wheelGroup.rotation.y += dx * 0.01;
      wheelGroup.rotation.x = Math.max(-0.6, Math.min(0.6, wheelGroup.rotation.x + dy * 0.008));
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 460;
      const h = container.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      if (!isDragging) {
        wheelGroup.rotation.z -= 0.009;
        wheelGroup.rotation.y = 0.45 + Math.sin(t * 0.6) * 0.28;
      }
      scanRing.rotation.x = Math.PI / 2 + Math.sin(t * 1.4) * 0.12;
      scanRing.position.y = Math.sin(t * 1.8) * 0.35;
      scanRingMat.color.setHex(statusColorRef.current);
      statusGlowLight.color.setHex(statusColorRef.current);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="tire-scene-wrapper">
      <div className="tire-scene-hud">
        <span className="hud-pill">{label}</span>
        <span className={`hud-pill status-${healthStatus}`}>
          Dibujo mín: {treadMm.toFixed(1)} mm
        </span>
      </div>
      {webglError ? (
        <div className="tire-scene-canvas" style={{ display: 'grid', placeItems: 'center', color: '#94a3b8' }}>
          WebGL no disponible en este navegador
        </div>
      ) : (
        <div ref={mountRef} className="tire-scene-canvas" />
      )}
      <div className="tire-scene-hint">Arrastra para rotar el neumático 3D (Three.js)</div>
    </div>
  );
};
