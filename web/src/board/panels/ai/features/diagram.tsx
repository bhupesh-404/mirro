import { Workflow } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { AiJobResult } from '../../../../api';
import { useBoard } from '../../../BoardContext';
import styles from '../Ai.module.css';
import type { AiFeature, AiStartProps } from './aiFeature';

function Start({ disabled, actions, start }: AiStartProps) {
  const { can } = useBoard();
  const [prompt, setPrompt] = useState('');

  const drawDiagram = (event: FormEvent) => {
    event.preventDefault();
    const { x, y } = actions.viewportCenter();
    start({ type: 'diagram', prompt: prompt.trim(), x: Math.round(x), y: Math.round(y) }, () => setPrompt(''));
  };

  return (
    <form className={styles.stack} onSubmit={drawDiagram}>
      <label htmlFor="diagram-prompt" className="sr-only">
        Describe the diagram
      </label>
      <textarea
        id="diagram-prompt"
        className="input"
        rows={3}
        placeholder="e.g. Draw the architecture of a URL shortener"
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        disabled={!can.edit}
      />
      <button type="submit" className="btn btn-primary" disabled={disabled || !prompt.trim()}>
        <Workflow size={16} /> Generate diagram
      </button>
    </form>
  );
}

function Result({ result }: { result: AiJobResult }) {
  return (
    <p className={styles.result}>
      {result.title && <strong>{result.title}: </strong>}
      {result.nodeCount ?? 0} shapes, {result.edgeCount ?? 0} connectors
    </p>
  );
}

export const diagram: AiFeature = { title: 'Text to diagram', section: 'Text to diagram', Start, Result };
