/**
 * Custom error classes for API error handling
 *
 * Provides typed error handling with proper error classification
 * and message extraction utilities.
 */

/**
 * Error thrown when API returns an error response
 */
export class ApiError extends Error {
  readonly name = 'ApiError';

  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
    public readonly details?: unknown
  ) {
    super(message);
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

/**
 * Error thrown when network request fails (timeout, offline, etc.)
 */
export class NetworkError extends Error {
  readonly name = 'NetworkError';

  constructor(message: string = 'Network request failed') {
    super(message);
    Object.setPrototypeOf(this, NetworkError.prototype);
  }
}

/**
 * Type guard to check if an error is an ApiError
 */
function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/**
 * The question itself was wrong (no such station, no such train), so asking it again gets the same answer
 */
export const isRefusal = (error: unknown): boolean =>
  error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;

/**
 * Type guard to check if an error is a NetworkError
 */
function isNetworkError(error: unknown): error is NetworkError {
  return error instanceof NetworkError;
}

/**
 * Extract a user-friendly error message from any error type
 */
export function getErrorMessage(error: unknown): string {
  if (isApiError(error)) {
    if (error.status >= 500 || error.status === 429) return 'Chicago Rail isn’t answering right now. Try again in a moment.';
    return error.message;
  }
  if (isNetworkError(error)) {
    return 'Can’t connect. Check your internet connection and try again.';
  }
  // Anything else is a bug or an answer we couldn't read: don't show its internals
  return 'Something went wrong loading this. Try again in a moment.';
}
