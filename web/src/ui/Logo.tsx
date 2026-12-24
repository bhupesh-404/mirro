import { Link } from 'react-router';
import styles from './ui.module.css';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={styles.logo} aria-label="Mirro home">
      <img src="/favicon.svg" alt="" width={28} height={28} />
      {!compact && <span>Mirro</span>}
    </Link>
  );
}
