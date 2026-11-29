// The package ships no types; we only use DropInViewer + SceneFormat.
declare module '@mkkellogg/gaussian-splats-3d' {
  import type { Object3D } from 'three';
  export const SceneFormat: { Splat: number; KSplat: number; Ply: number };
  export const LogLevel: { None: number };
  export class DropInViewer extends Object3D {
    constructor(options?: Record<string, unknown>);
    addSplatScene(path: string, options?: Record<string, unknown>): Promise<void> & { abort?: () => void };
    dispose(): Promise<void>;
  }
}
