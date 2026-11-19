// errors.js: turns an ApiError (or anything thrown) into a sentence a
// passenger, conductor or operator can act on.

const KNOWN = {
  SEAT_TAKEN: 'Someone else just booked that seat. The seat map has been refreshed. Please choose another seat.',
  INVALID_CREDENTIALS: 'That email and password do not match.',
  RESOURCE_OVERLAP: 'That bus or driver is already busy at that time.',
  PLATFORM_OVERLAP: 'That platform is already used within 15 minutes of this departure.',
  EMAIL_TAKEN: 'An account with that email already exists. Try logging in.',
  NETWORK: 'Cannot reach the server. Check your connection and try again.',
};

// errorText: a readable message; '' for nothing.
export function errorText(err) {
  if (!err) return '';
  return KNOWN[err.code] ?? err.message ?? String(err);
}
