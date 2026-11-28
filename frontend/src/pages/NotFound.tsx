import { Compass } from 'lucide-react';
import { EmptyState, LinkButton } from '@/components/ui';

export default function NotFound() {
  return (
    <div className="card">
      <EmptyState
        icon={Compass}
        title="Página no encontrada"
        description="La dirección no existe o se ha movido."
        action={<LinkButton to="/">Ir al dashboard</LinkButton>}
      />
    </div>
  );
}
