import type { ComponentType } from 'react';
import type { AiJobRequest, AiJobResult } from '../../../../api';
import type { BoardActions } from '../../../useBoardActions';

/** What the control that starts a job gets from the AI panel. */
export interface AiStartProps {
  /** True while the user may not edit, or while another job is being sent. */
  disabled: boolean;
  selection: readonly string[];
  actions: BoardActions;
  start: (request: AiJobRequest, onStarted?: () => void) => void;
}

/** One AI feature as the board shows it. Each lives in its own file and is listed in `index.ts`. */
export interface AiFeature {
  /** Name on the job card and in notices. */
  title: string;
  /** Section of the AI panel its control sits in; features that share a section are shown together. */
  section: string;
  Start: ComponentType<AiStartProps>;
  /** What a finished job shows on its card. */
  Result: ComponentType<{ result: AiJobResult }>;
}
