import {
  Box,
  CircleDot,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  PlusCircle,
  ScanSearch,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Etiqueta pequeña (p. ej. módulo pendiente de integrar). */
  tag?: string;
  /** Muestra el contador de detecciones pendientes. */
  pendingBadge?: boolean;
  end?: boolean;
}

export const NAV_MAIN: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/nueva-inspeccion', label: 'Nueva inspección', icon: PlusCircle },
  { to: '/inspecciones', label: 'Inspecciones', icon: ClipboardCheck },
];

export const NAV_TOOLS: NavItem[] = [
  { to: '/rodi-ai', label: 'Rodi AI', icon: ScanSearch, pendingBadge: true },
  { to: '/neumaticos', label: 'Neumáticos', icon: CircleDot },
  { to: '/timamfaya', label: 'Timamfaya', icon: Box, tag: '3D' },
  { to: '/informes', label: 'Informes', icon: FileText },
];

export const ALL_NAV = [...NAV_MAIN, ...NAV_TOOLS];
