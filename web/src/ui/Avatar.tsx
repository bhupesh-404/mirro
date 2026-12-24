import { colorForUser, initials } from '../lib/colors';
import styles from './ui.module.css';

interface AvatarProps {
  userId: string;
  name: string;
  color?: string;
  size?: number;
  /** Tooltip; defaults to the name. */
  label?: string;
}

export function Avatar({ userId, name, color = colorForUser(userId), size = 30, label = name }: AvatarProps) {
  return (
    <span className={styles.avatar} style={{ background: color, width: size, height: size, fontSize: size * 0.4 }} title={label}>
      {initials(name)}
    </span>
  );
}
