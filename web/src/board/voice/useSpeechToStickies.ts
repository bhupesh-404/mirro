import { useEffect, useRef, useState } from 'react';
import { useLatest } from '../hooks/useLatest';

/** The parts of the Web Speech API we use; browsers ship it as `SpeechRecognition` or `webkitSpeechRecognition`. */
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

type RecognitionConstructor = new () => Recognition;

function findRecognition(): RecognitionConstructor | undefined {
  const speechWindow = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
}

/** Silent stretches in a row (each a few seconds long) after which listening stops by itself. */
export const MAX_SILENT_SESSIONS = 6;

/**
 * Whether to keep listening when the browser ends a recognition session. Chrome ends one after every few
 * seconds of silence, which must not stop dictation in the middle of a discussion; a real problem, or a long
 * silence, does stop it.
 */
export function shouldKeepListening(error: string | null, silentSessions: number): boolean {
  if (error !== null && error !== 'no-speech') return false;
  return silentSessions < MAX_SILENT_SESSIONS;
}

/** A sentence for the user about a speech recognition error code; null when there is nothing to report. */
export function speechErrorMessage(code: string): string | null {
  switch (code) {
    case 'aborted':
    case 'no-speech': // a pause, not a problem: see shouldKeepListening
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access is blocked. Allow it in the browser to turn speech into sticky notes.';
    case 'audio-capture':
      return 'No microphone was found.';
    case 'network':
      // Also what Brave reports, online or not: it blocks the speech service that Chrome and Edge use.
      return 'The speech service could not be reached. Check your connection, or use Chrome or Edge (Brave blocks it).';
    default:
      return `Voice input stopped (${code}).`;
  }
}

/**
 * Voice to sticky notes: while listening, every finished phrase is passed to `onPhrase`. Listening goes on
 * through pauses until the user stops it, nobody has spoken for a while, or something goes wrong; the last two
 * are passed to `onError` as a sentence for the user.
 */
export function useSpeechToStickies(onPhrase: (text: string) => void, onError?: (message: string) => void) {
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const latestOnPhrase = useLatest(onPhrase);
  const latestOnError = useLatest(onError);
  const Speech = findRecognition();

  useEffect(
    () => () => {
      const running = recognition.current;
      recognition.current = null;
      running?.stop();
    },
    [],
  );

  const start = () => {
    if (!Speech) return;
    const next = new Speech();
    next.continuous = true;
    next.interimResults = false;
    next.lang = navigator.language;
    let silentSessions = 0;
    let heardSomething = false;
    let error: string | null = null;
    next.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript.trim();
        if (result.isFinal && text) {
          heardSomething = true;
          latestOnPhrase.current(text);
        }
      }
    };
    next.onerror = (event) => {
      error = event.error;
      const message = speechErrorMessage(event.error);
      if (message) latestOnError.current?.(message);
    };
    next.onend = () => {
      silentSessions = heardSomething ? 0 : silentSessions + 1;
      const wanted = recognition.current === next; // cleared by stop() and when the board closes
      if (wanted && shouldKeepListening(error, silentSessions)) {
        heardSomething = false;
        error = null;
        try {
          next.start();
          return;
        } catch {
          latestOnError.current?.('Voice input stopped. Click the microphone to start it again.');
        }
      } else if (wanted && (error === null || error === 'no-speech')) {
        latestOnError.current?.('Voice input stopped: nothing was heard for a while.');
      }
      if (wanted) recognition.current = null;
      setListening(false);
    };
    try {
      next.start();
    } catch {
      latestOnError.current?.('Voice input could not start. Try again in a moment.');
      return;
    }
    recognition.current = next;
    setListening(true);
  };

  const stop = () => {
    const running = recognition.current;
    recognition.current = null; // tells onend that this stop is on purpose
    running?.stop();
  };

  return { supported: Speech !== undefined, listening, toggle: listening ? stop : start };
}
