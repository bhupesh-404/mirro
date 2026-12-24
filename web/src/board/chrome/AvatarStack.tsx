import { Avatar } from '../../ui/Avatar';
import { useBoard } from '../BoardContext';
import { uniqueUsers } from '../sync/presence';
import { usePeers } from '../sync/usePeers';
import styles from './Chrome.module.css';

const MAX_SHOWN = 4;

/** Who is on the board right now: you first, then everyone else once, however many tabs they have open. */
export function AvatarStack() {
  const { session, user } = useBoard();
  const others = uniqueUsers(usePeers(session.awareness)).filter((other) => other.id !== user.id);
  const hidden = others.length - MAX_SHOWN;

  return (
    <div className={styles.avatars} aria-label={`${others.length + 1} online`}>
      <Avatar userId={user.id} name={user.name} label={`${user.name} (you)`} />
      {others.slice(0, MAX_SHOWN).map((other) => (
        <Avatar key={other.id} userId={other.id} name={other.name} color={other.color} />
      ))}
      {hidden > 0 && <span className={styles.moreAvatars} title={others.slice(MAX_SHOWN).map((o) => o.name).join(', ')}>+{hidden}</span>}
    </div>
  );
}
