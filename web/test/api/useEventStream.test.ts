import { describe, expect, it } from 'vitest';
import { parseEventData } from '../../src/api/useEventStream';

describe('parseEventData', () => {
  it('parses a JSON payload', () => {
    expect(parseEventData('{"jobId":"j1","status":"running"}')).toEqual({ jobId: 'j1', status: 'running' });
  });

  it('gives undefined for an empty or malformed payload instead of throwing', () => {
    expect(parseEventData('')).toBeUndefined();
    expect(parseEventData('not json')).toBeUndefined();
    expect(parseEventData(undefined)).toBeUndefined();
  });
});
