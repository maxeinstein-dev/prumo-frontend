import { appTx } from './appTexts';

/**
 * Sanitizes Firebase error messages to prevent exposing sensitive information
 */
export function sanitizeFirebaseError(error: any): string {
  if (!error) {
    return appTx('appErrUnexpected');
  }

  const errorCode = error?.code || '';
  const errorMessage = error?.message || '';

  // Map Firebase error codes to user-friendly messages
   
  const errorMessages: Record<string, string> = {
    // Authentication errors
    'auth/email-already-in-use': appTx('appErrEmailInUse'),
    'auth/invalid-email': appTx('appErrInvalidEmail'),
    'auth/operation-not-allowed': appTx('appErrOpNotAllowed'),
    'auth/weak-password': appTx('appErrWeakPassword'),
    'auth/user-disabled': appTx('appErrUserDisabled'),
    'auth/user-not-found': appTx('appErrBadCredentials'),
    'auth/wrong-password': appTx('appErrBadCredentials'),
    'auth/invalid-credential': appTx('appErrBadCredentials'),
    'auth/too-many-requests': appTx('appErrTooManyRequests'),
    'auth/network-request-failed': appTx('appErrNetwork'),
    
    // Firestore errors
    'permission-denied': appTx('appErrPermissionDenied'),
    'unavailable': appTx('appErrUnavailable'),
    'deadline-exceeded': appTx('appErrDeadline'),
    'unauthenticated': appTx('appErrUnauthenticated'),
    
    // Generic errors
    'failed-precondition': appTx('appErrPrecondition'),
    'aborted': appTx('appErrAborted'),
    'out-of-range': appTx('appErrOutOfRange'),
    'unimplemented': appTx('appErrUnimplemented'),
    'internal': appTx('appErrInternal'),
    'not-found': appTx('appErrNotFound'),
    'already-exists': appTx('appErrAlreadyExists'),
    'resource-exhausted': appTx('appErrResourceExhausted'),
  };

  // Check for known error codes
  if (errorCode && errorMessages[errorCode]) {
    return errorMessages[errorCode];
  }

  // Check if error message contains sensitive information
  const sensitivePatterns = [
    /firebase/i,
    /api[_-]?key/i,
    /password/i,
    /token/i,
    /secret/i,
    /credential/i,
    /stack trace/i,
    /at\s+\w+\./i, // Stack trace patterns
  ];

  // If message contains sensitive info, return generic message
  if (errorMessage && sensitivePatterns.some(pattern => pattern.test(errorMessage))) {
    return appTx('appErrGeneric');
  }

  // Return sanitized message (limit length)
  if (errorMessage) {
    return errorMessage.slice(0, 200);
  }

  return appTx('appErrUnexpected');
}
