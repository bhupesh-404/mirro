import { LogOut } from 'lucide-react';
import { useAuth, useCurrentUser } from '../auth/AuthProvider';
import { NotificationsBell } from '../notifications/NotificationsBell';
import { Avatar } from '../ui/Avatar';
import { Dropdown, MenuItem } from '../ui/Dropdown';
import { Logo } from '../ui/Logo';
import styles from './Home.module.css';

export function AppHeader() {
  const { user } = useCurrentUser();
  const { signOut } = useAuth();
  return (
    <header className={styles.header}>
      <Logo />
      <div className={styles.headerActions}>
        <NotificationsBell />
        <Dropdown
          trigger={({ open, toggle }) => (
            <button type="button" className={styles.userButton} aria-expanded={open} onClick={toggle}>
              <Avatar userId={user.id} name={user.name} size={28} />
              <span>{user.name}</span>
            </button>
          )}
        >
          {() => (
            <>
              <p className={styles.menuEmail}>{user.email}</p>
              <MenuItem icon={<LogOut size={16} />} label="Sign out" onSelect={signOut} />
            </>
          )}
        </Dropdown>
      </div>
    </header>
  );
}
