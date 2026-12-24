import { FileText } from 'lucide-react';
import type { AiJobResult } from '../../../../api';
import styles from '../Ai.module.css';
import { AiActionButton } from './AiActionButton';
import type { AiFeature, AiStartProps } from './aiFeature';

function Start({ disabled, start }: AiStartProps) {
  return (
    <AiActionButton
      icon={FileText}
      label="Summarise board"
      hint="Summary and action items, placed on the board"
      disabled={disabled}
      onClick={() => start({ type: 'summary' })}
    />
  );
}

function Result({ result }: { result: AiJobResult }) {
  return (
    <div className={styles.result}>
      {result.summary && <p>{result.summary}</p>}
      {result.actionItems && result.actionItems.length > 0 && (
        <>
          <h4>Action items</h4>
          <ul>
            {result.actionItems.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export const summary: AiFeature = { title: 'Board summary', section: 'Organise', Start, Result };
