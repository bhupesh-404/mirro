import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import styles from './Home.module.css';

interface InlineCreateProps {
  id: string;
  buttonLabel: string;
  placeholder: string;
  pending: boolean;
  error?: string;
  /** Resolves when created; the form then closes. */
  onCreate: (name: string) => Promise<unknown>;
}

/** A "+ New …" button that turns into a one-field form. */
export function InlineCreate({ id, buttonLabel, placeholder, pending, error, onCreate }: InlineCreateProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  if (!open) {
    return (
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        <Plus size={15} /> {buttonLabel}
      </button>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onCreate(name.trim()).then(
      () => {
        setName('');
        setOpen(false);
      },
      () => undefined, // shown through `error`; keep what was typed
    );
  };

  return (
    <form className={styles.inlineCreate} onSubmit={submit}>
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <input id={id} className="input" placeholder={placeholder} value={name} onChange={(event) => setName(event.target.value)} autoFocus required />
      <button type="submit" className="btn btn-primary btn-sm" disabled={pending || !name.trim()}>
        Create
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {error && <p className="field-error">{error}</p>}
    </form>
  );
}
