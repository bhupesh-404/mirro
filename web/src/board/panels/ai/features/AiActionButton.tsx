import type { LucideIcon } from 'lucide-react';
import styles from '../Ai.module.css';

interface AiActionButtonProps {
  icon: LucideIcon;
  label: string;
  hint: string;
  disabled: boolean;
  onClick: () => void;
}

/** The usual control for a feature that needs no typing: icon, name and one line saying what it does. */
export function AiActionButton({ icon: Icon, label, hint, disabled, onClick }: AiActionButtonProps) {
  return (
    <button type="button" className={styles.aiAction} disabled={disabled} onClick={onClick}>
      <Icon size={18} />
      <span>
        <strong>{label}</strong>
        <span className="muted">{hint}</span>
      </span>
    </button>
  );
}
