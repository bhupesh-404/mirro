import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './Panels.module.css';

interface SidePanelProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** Shell of the right-hand panel; only one is open at a time. */
export function SidePanel({ title, onClose, children }: SidePanelProps) {
  return (
    <aside className={styles.panel} aria-label={title}>
      <header className={styles.header}>
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Close panel" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <div className={styles.body}>{children}</div>
    </aside>
  );
}

export function PanelSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      {title && <h3 className={styles.sectionTitle}>{title}</h3>}
      {children}
    </section>
  );
}
