import { describe, expect, it } from 'vitest';
import { MAX_SILENT_SESSIONS, shouldKeepListening, speechErrorMessage } from '../../../src/board/voice/useSpeechToStickies';

describe('speechErrorMessage', () => {
  it('explains a blocked microphone', () => {
    expect(speechErrorMessage('not-allowed')).toMatch(/Microphone access is blocked/);
    expect(speechErrorMessage('service-not-allowed')).toMatch(/Microphone access is blocked/);
  });

  it('says nothing when the user stopped listening or paused', () => {
    expect(speechErrorMessage('aborted')).toBeNull();
    expect(speechErrorMessage('no-speech')).toBeNull();
  });

  it('still reports unknown codes', () => {
    expect(speechErrorMessage('bad-grammar')).toContain('bad-grammar');
  });
});

describe('shouldKeepListening', () => {
  it('goes on through a pause: the browser ends the session, the user did not', () => {
    expect(shouldKeepListening(null, 0)).toBe(true);
    expect(shouldKeepListening('no-speech', 1)).toBe(true);
  });

  it('stops after a long silence', () => {
    expect(shouldKeepListening('no-speech', MAX_SILENT_SESSIONS)).toBe(false);
  });

  it('stops on a real problem', () => {
    expect(shouldKeepListening('not-allowed', 0)).toBe(false);
    expect(shouldKeepListening('network', 0)).toBe(false);
  });
});
