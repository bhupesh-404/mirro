import { CloudOff, Loader2, ShieldAlert, Wifi } from 'lucide-react';
import type { ConnectionState } from '../sync/connectionState';
import styles from './Chrome.module.css';

const BADGES: Record<ConnectionState, { label: string; tone: string; icon: typeof Wifi }> = {
  connected: { label: 'Connected', tone: 'badge-success', icon: Wifi },
  connecting: { label: 'Connecting…', tone: '', icon: Loader2 },
  reconnecting: { label: 'Reconnecting… changes saved locally', tone: 'badge-warning', icon: Loader2 },
  offline: { label: 'Offline — changes saved locally', tone: 'badge-warning', icon: CloudOff },
  denied: { label: 'No live access to this board', tone: 'badge-danger', icon: ShieldAlert },
};

export function ConnectionBadge({ state }: { state: ConnectionState }) {
  const { label, tone, icon: Icon } = BADGES[state];
  const spinning = state === 'connecting' || state === 'reconnecting';
  return (
    <span className={`badge ${tone} ${styles.connection}`} role="status" aria-live="polite">
      <Icon size={13} className={spinning ? 'spin' : undefined} />
      {label}
    </span>
  );
}
