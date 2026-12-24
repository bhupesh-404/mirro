import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../../api/http';
import { queryKeys } from '../../../api/queryKeys';
import { versionApi, type Version } from '../../../api/versions';
import { formatDateTime, timeAgo } from '../../../ui/format';
import { InlineLoader } from '../../../ui/PageStatus';
import { useBoard } from '../../BoardContext';
import shared from '../Panels.module.css';
import styles from './History.module.css';
import { PanelSection, SidePanel } from '../SidePanel';

const KIND_LABELS: Record<Version['kind'], string> = {
  auto: 'Auto-save',
  manual: 'Saved version',
  restore: 'Restore point',
};

/** Version list with "Save version" and "Restore". A restore is a normal edit, so it reaches everyone live. */
export function HistoryPanel({ onClose }: { onClose: () => void }) {
  const { board, can } = useBoard();
  const queryClient = useQueryClient();
  const versions = useQuery({ queryKey: queryKeys.versions(board.id), queryFn: () => versionApi.list(board.id) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.versions(board.id) });
  const [label, setLabel] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (name: string) => versionApi.save(board.id, name),
    onSuccess: () => {
      setLabel('');
      return refresh();
    },
  });
  const restore = useMutation({
    mutationFn: (versionId: string) => versionApi.restore(board.id, versionId),
    onSuccess: () => {
      setConfirmingId(null);
      return refresh();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(label.trim() || `Version ${new Date().toLocaleString()}`);
  };

  return (
    <SidePanel title="Version history" onClose={onClose}>
      {can.edit && (
        <PanelSection>
          <form className={shared.inlineForm} onSubmit={submit}>
            <label htmlFor="version-label" className="sr-only">
              Version name
            </label>
            <input id="version-label" className="input" placeholder="Name this version" value={label} onChange={(event) => setLabel(event.target.value)} />
            <button type="submit" className="btn btn-primary" disabled={save.isPending}>
              <Save size={15} /> Save
            </button>
          </form>
          {save.isError && <p className="alert">{errorMessage(save.error)}</p>}
        </PanelSection>
      )}

      {restore.isSuccess && <p className={shared.success}>Version restored for everyone on the board.</p>}
      {restore.isError && <p className="alert">{errorMessage(restore.error)}</p>}
      {versions.isPending && <InlineLoader label="Loading versions…" />}
      {versions.isError && <p className="alert">{errorMessage(versions.error)}</p>}
      {versions.isSuccess && versions.data.length === 0 && (
        <p className={shared.empty}>No versions yet. The board is saved automatically as people edit; save a named version to mark a milestone.</p>
      )}

      <ol className={shared.list}>
        {versions.data?.map((version) => (
          <li key={version.id} className={shared.card}>
            <div className={shared.cardHeader}>
              <strong>{version.label || KIND_LABELS[version.kind]}</strong>
              <span className="badge">{KIND_LABELS[version.kind]}</span>
            </div>
            <p className="muted" title={formatDateTime(version.createdAt)}>
              {version.objectCount} objects · {version.createdByName ?? 'Mirro'} · {timeAgo(version.createdAt)}
            </p>
            {can.edit &&
              (confirmingId === version.id ? (
                <div className={styles.confirm}>
                  <p>Restore this version? Everyone on the board will see it at once. You can restore a newer version to go back.</p>
                  <div className={shared.row}>
                    <button type="button" className="btn btn-primary btn-sm" disabled={restore.isPending} onClick={() => restore.mutate(version.id)}>
                      {restore.isPending ? 'Restoring…' : 'Restore'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmingId(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-sm" onClick={() => setConfirmingId(version.id)}>
                  <RotateCcw size={14} /> Restore
                </button>
              ))}
          </li>
        ))}
      </ol>
    </SidePanel>
  );
}
