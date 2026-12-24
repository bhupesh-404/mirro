import { MessageSquareWarning } from 'lucide-react';
import type { AiJobResult } from '../../../../api';
import styles from '../Ai.module.css';
import { AiActionButton } from './AiActionButton';
import type { AiFeature, AiStartProps } from './aiFeature';

function Start({ disabled, start }: AiStartProps) {
  return (
    <AiActionButton
      icon={MessageSquareWarning}
      label="Critique design"
      hint="The AI reviews the diagram and leaves comments"
      disabled={disabled}
      onClick={() => start({ type: 'critique' })}
    />
  );
}

function Result({ result }: { result: AiJobResult }) {
  return <p className={styles.result}>Left {result.commentIds?.length ?? 0} comments on the board. Open Comments to read them.</p>;
}

export const critique: AiFeature = { title: 'Design critique', section: 'Organise', Start, Result };
