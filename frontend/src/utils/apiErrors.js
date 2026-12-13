export function getApiErrorMessage(error) {
  return error?.userMessage || error?.message || 'Something went wrong. Please try again.';
}
