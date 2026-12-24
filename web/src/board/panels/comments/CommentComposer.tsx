import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Member } from '../../../api';
import styles from './Comments.module.css';
import { activeMention, insertMention, mentionedUserIds, type ActiveMention } from './mentions';

const MAX_SUGGESTIONS = 6;

interface CommentComposerProps {
  members: readonly Member[];
  placeholder: string;
  submitLabel: string;
  pending: boolean;
  autoFocus?: boolean;
  /** Resolves when saved; the box is cleared only then, so a failed send keeps the text. */
  onSubmit: (body: string, mentions: string[]) => Promise<unknown>;
  onCancel?: () => void;
}

/** Comment box with @mention autocomplete from the board's members. */
export function CommentComposer({ members, placeholder, submitLabel, pending, autoFocus, onSubmit, onCancel }: CommentComposerProps) {
  const [body, setBody] = useState('');
  const [mention, setMention] = useState<ActiveMention | null>(null);
  const [highlighted, setHighlighted] = useState(0);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const query = mention?.query.toLowerCase() ?? '';
  const suggestions = mention
    ? members.filter((m) => m.name.toLowerCase().includes(query) || m.email.toLowerCase().includes(query)).slice(0, MAX_SUGGESTIONS)
    : [];

  // In a reply the list opens below the text, which can be past the end of the visible part of the panel.
  const suggesting = suggestions.length > 0;
  useEffect(() => {
    if (suggesting) list.current?.scrollIntoView({ block: 'nearest' });
  }, [suggesting]);

  const change = (text: string, caret: number) => {
    setBody(text);
    setMention(activeMention(text, caret));
    setHighlighted(0);
  };

  const choose = (member: Member) => {
    if (!mention) return;
    const next = insertMention(body, mention, member.name);
    setBody(next.text);
    setMention(null);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  const submit = () => {
    const text = body.trim();
    if (!text || pending) return;
    onSubmit(text, mentionedUserIds(text, members)).then(
      () => setBody(''),
      () => undefined, // the caller shows the error; the text stays for another try
    );
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (suggesting) {
      const moves: Record<string, () => void> = {
        ArrowDown: () => setHighlighted((i) => (i + 1) % suggestions.length),
        ArrowUp: () => setHighlighted((i) => (i - 1 + suggestions.length) % suggestions.length),
        Enter: () => choose(suggestions[highlighted]),
        Tab: () => choose(suggestions[highlighted]),
        Escape: () => setMention(null),
      };
      const move = moves[event.key];
      if (move) {
        event.preventDefault();
        move();
        return;
      }
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className={styles.composer}>
      <textarea
        ref={textarea}
        className="input"
        rows={3}
        value={body}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        onChange={(event) => change(event.target.value, event.target.selectionStart)}
        onKeyDown={handleKeyDown}
      />
      {suggesting && (
        <ul ref={list} className={styles.suggestions} role="listbox" aria-label="Mention someone">
          {suggestions.map((member, i) => (
            <li key={member.userId} role="option" aria-selected={i === highlighted}>
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(member)}>
                <strong>{member.name}</strong> <span className="muted">{member.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.composerActions}>
        <span className={styles.hint}>@ to mention · Ctrl+Enter to send</span>
        {onCancel && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" className="btn btn-primary btn-sm" disabled={!body.trim() || pending} onClick={submit}>
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
