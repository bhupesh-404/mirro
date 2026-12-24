import { useCallback, useRef, useState, type ReactNode } from 'react';
import styles from './ui.module.css';
import { useDismiss } from './useDismiss';

interface DropdownProps {
  /** Renders the trigger; call `toggle` from its click handler. */
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  /** Renders the menu; call `close` after an item is chosen. */
  children: (close: () => void) => ReactNode;
  placement?: 'below' | 'right';
}

export function Dropdown({ trigger, children, placement = 'below' }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  return (
    <div ref={ref} className={styles.dropdown}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div className={styles.menu} data-placement={placement} role="menu">
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ icon, label, onSelect }: { icon?: ReactNode; label: string; onSelect: () => void }) {
  return (
    <button type="button" role="menuitem" className={styles.menuItem} onClick={onSelect}>
      {icon}
      <span>{label}</span>
    </button>
  );
}
