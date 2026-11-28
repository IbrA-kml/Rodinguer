import { Component, type ReactNode } from 'react';

/** Catches WebGL / GLB failures and shows the Catalan fallback instead of a blank page. */
export class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error('Visor 3D: error de càrrega', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** True if the browser can create a WebGL context at all. */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
