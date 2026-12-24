import { Group } from 'lucide-react';
import type { AiJobResult } from '../../../../api';
import { useBoard } from '../../../BoardContext';
import { useBoardObjects } from '../../../hooks/useBoardObjects';
import styles from '../Ai.module.css';
import { AiActionButton } from './AiActionButton';
import type { AiFeature, AiStartProps } from './aiFeature';

function Start({ disabled, selection, start }: AiStartProps) {
  const { session } = useBoard();
  const objects = useBoardObjects(session.store);
  const stickyIds = selection.filter((id) => objects.get(id)?.type === 'sticky');
  const ready = stickyIds.length >= 2;
  return (
    <AiActionButton
      icon={Group}
      label="Cluster selected notes"
      hint={ready ? `Group ${stickyIds.length} sticky notes into themes` : 'Select 2 or more sticky notes first'}
      disabled={disabled || !ready}
      onClick={() => start({ type: 'cluster', objectIds: stickyIds })}
    />
  );
}

function Result({ result }: { result: AiJobResult }) {
  return (
    <ul className={styles.result}>
      {result.themes?.map((theme) => (
        <li key={theme.label}>
          {theme.label} <span className="muted">({theme.noteIds.length} notes)</span>
        </li>
      ))}
    </ul>
  );
}

export const cluster: AiFeature = { title: 'Cluster sticky notes', section: 'Organise', Start, Result };
