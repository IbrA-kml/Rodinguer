import { Component, type ReactNode } from 'react';

/** Catches a crash of the lazily loaded 3D viewer (e.g. no WebGL) without killing the panel. */
export class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: unknown) { console.error('[timamfaya] viewer error', err); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
