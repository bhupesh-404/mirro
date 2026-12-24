import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Link2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { boardApi } from '../../../api/boards';
import type { Role, ShareRole } from '../../../api/common';
import { errorMessage } from '../../../api/http';
import { queryKeys } from '../../../api/queryKeys';
import { Avatar } from '../../../ui/Avatar';
import { ROLE_LABELS } from '../../../ui/format';
import { InlineLoader } from '../../../ui/PageStatus';
import { useBoard } from '../../BoardContext';
import shared from '../Panels.module.css';
import styles from './Share.module.css';
import { PanelSection, SidePanel } from '../SidePanel';

const LINK_ROLES: ShareRole[] = ['editor', 'commenter', 'viewer'];
const MEMBER_ROLES: Role[] = ['owner', 'editor', 'commenter', 'viewer'];

/** Owner only: share links per role, and the people who can open the board. */
export function SharePanel({ onClose }: { onClose: () => void }) {
  const { board, user } = useBoard();
  const queryClient = useQueryClient();
  const links = useQuery({ queryKey: queryKeys.shareLinks(board.id), queryFn: () => boardApi.shareLinks(board.id) });
  const members = useQuery({ queryKey: queryKeys.members(board.id), queryFn: () => boardApi.members(board.id) });
  const [role, setRole] = useState<ShareRole>('editor');

  const refreshLinks = () => queryClient.invalidateQueries({ queryKey: queryKeys.shareLinks(board.id) });
  const createLink = useMutation({
    mutationFn: (linkRole: ShareRole) => boardApi.createShareLink(board.id, linkRole),
    onSuccess: (link) => {
      void navigator.clipboard?.writeText(link.url);
      return refreshLinks();
    },
  });
  const revokeLink = useMutation({ mutationFn: (token: string) => boardApi.revokeShareLink(board.id, token), onSuccess: refreshLinks });
  const changeRole = useMutation({
    mutationFn: ({ userId, role: next }: { userId: string; role: Role }) => boardApi.setMemberRole(board.id, userId, next),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.members(board.id) }),
  });

  const error = createLink.error ?? revokeLink.error ?? changeRole.error;

  return (
    <SidePanel title="Share board" onClose={onClose}>
      {error && <p className="alert">{errorMessage(error)}</p>}

      <PanelSection title="Invite with a link">
        <div className={shared.inlineForm}>
          <label htmlFor="link-role" className="sr-only">
            Role for people who open the link
          </label>
          <select id="link-role" className="input" value={role} onChange={(event) => setRole(event.target.value as ShareRole)}>
            {LINK_ROLES.map((value) => (
              <option key={value} value={value}>
                Can {value === 'editor' ? 'edit' : value === 'commenter' ? 'comment' : 'view'}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-primary" disabled={createLink.isPending} onClick={() => createLink.mutate(role)}>
            <Link2 size={15} /> Create link
          </button>
        </div>
        {createLink.isSuccess && <p className={shared.success}>Link created and copied to your clipboard.</p>}
        {links.isPending && <InlineLoader />}
        <ul className={shared.list}>
          {links.data?.map((link) => (
            <li key={link.token} className={styles.linkRow}>
              <span className="badge badge-primary">{ROLE_LABELS[link.role]}</span>
              <span className={styles.linkUrl} title={link.url}>
                {link.url}
              </span>
              <CopyButton text={link.url} />
              <button type="button" className="icon-btn" aria-label="Revoke link" title="Revoke link" onClick={() => revokeLink.mutate(link.token)}>
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      </PanelSection>

      <PanelSection title="People with access">
        {members.isPending && <InlineLoader />}
        <ul className={shared.list}>
          {members.data?.map((member) => (
            <li key={member.userId} className={styles.memberRow}>
              <Avatar userId={member.userId} name={member.name} size={28} />
              <span className={styles.memberName}>
                <strong>
                  {member.name}
                  {member.userId === user.id && ' (you)'}
                </strong>
                <span className="muted">{member.email}</span>
              </span>
              <select
                className="input"
                aria-label={`Role of ${member.name}`}
                value={member.role}
                disabled={member.userId === user.id || changeRole.isPending}
                onChange={(event) => changeRole.mutate({ userId: member.userId, role: event.target.value as Role })}
              >
                {MEMBER_ROLES.map((value) => (
                  <option key={value} value={value}>
                    {ROLE_LABELS[value]}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </PanelSection>
    </SidePanel>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button type="button" className="icon-btn" aria-label="Copy link" title={copied ? 'Copied' : 'Copy link'} onClick={() => void copy()}>
      {copied ? <Check size={15} color="var(--success)" /> : <Copy size={15} />}
    </button>
  );
}
