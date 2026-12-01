const transactionConflictCodes = new Set(['P2034', '40P01', '40001']);

export function isTransactionConflict(error) {
  let current = error;
  for (let depth = 0; current && depth < 5; depth += 1) {
    if (
      transactionConflictCodes.has(current.code) ||
      transactionConflictCodes.has(current.meta?.code)
    ) {
      return true;
    }
    current = current.cause;
  }
  return false;
}
