import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './ui.module.css';

export function FullPageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className={styles.fullPage} role="status">
      <Loader2 className="spin" size={28} color="var(--primary)" />
      <p className="muted">{label}</p>
    </div>
  );
}

interface FullPageMessageProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function FullPageMessage({ title, description, action }: FullPageMessageProps) {
  return (
    <div className={styles.fullPage}>
      <div className={styles.messageCard}>
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
        {action}
      </div>
    </div>
  );
}

export function InlineLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <p className={styles.inlineLoader} role="status">
      <Loader2 className="spin" size={16} /> {label}
    </p>
  );
}
