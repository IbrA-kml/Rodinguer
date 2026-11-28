import type { Viewer3DProps } from './contract';

/** STUB — replaced by the viewer module. Default export so the UI can lazy() it. */
export default function Viewer3D(props: Viewer3DProps) {
  return <div className={props.className}>Viewer3D ({props.markers.length} markers)</div>;
}
