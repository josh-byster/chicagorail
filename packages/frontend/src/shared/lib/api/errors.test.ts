import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError, getErrorMessage } from './errors';

describe('getErrorMessage', () => {
  it('never shows a rider a status code or a server’s own words for breaking', () => {
    for (const status of [429, 500, 502, 503]) {
      expect(getErrorMessage(new ApiError(`Request failed with status ${status}`, 'x', status))).toBe(
        'Chicago Rail isn’t answering right now. Try again in a moment.'
      );
    }
  });

  it('passes on what was wrong with the question', () => {
    expect(getErrorMessage(new ApiError('No station X', 'not_found', 404))).toBe('No station X');
  });

  it('says when it is the connection', () => {
    expect(getErrorMessage(new NetworkError())).toMatch(/^Can’t connect/);
  });
});
