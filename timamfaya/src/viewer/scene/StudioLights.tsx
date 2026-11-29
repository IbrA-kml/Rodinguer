import { Environment, Lightformer } from '@react-three/drei';

/**
 * Studio lighting without any network HDRI: light panels baked once into an environment
 * map (frames={1}) + one non-shadow key light. Cheap on phones.
 */
export function StudioLights() {
  return (
    <>
      <ambientLight intensity={0.25} />
      <directionalLight position={[5, 8, 4]} intensity={1.1} />
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#e9ebee']} />
        <Lightformer intensity={2.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer intensity={1.4} position={[-6, 2, 1]} rotation-y={Math.PI / 2} scale={[12, 2.5, 1]} />
        <Lightformer intensity={1.4} position={[6, 2, -1]} rotation-y={-Math.PI / 2} scale={[12, 2.5, 1]} />
        <Lightformer intensity={0.9} position={[0, 2, 8]} scale={[8, 2, 1]} />
        <Lightformer intensity={0.6} position={[0, 2, -8]} rotation-y={Math.PI} scale={[8, 2, 1]} />
        <Lightformer form="ring" color="#ffffff" intensity={1.2} position={[3, 4, 4]} scale={2} />
      </Environment>
    </>
  );
}
