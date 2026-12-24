import { Mic, MicOff } from 'lucide-react';
import { useBoard } from '../BoardContext';
import type { BoardActions } from '../useBoardActions';
import { useSpeechToStickies } from '../voice/useSpeechToStickies';

/** Voice to sticky notes. Hidden in browsers without speech recognition. */
export function VoiceButton({ actions }: { actions: BoardActions }) {
  const { notices } = useBoard();
  const voice = useSpeechToStickies(
    (text) => actions.addVoiceNote(text),
    (message) => notices.show({ tone: 'error', message }),
  );
  if (!voice.supported) return null;
  const label = voice.listening ? 'Stop voice notes' : 'Voice to sticky notes';
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} aria-pressed={voice.listening} onClick={voice.toggle}>
      {voice.listening ? <MicOff size={18} /> : <Mic size={18} />}
    </button>
  );
}
