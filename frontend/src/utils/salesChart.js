export function hasSalesActivity(report) {
  return Boolean(report?.buckets?.some(
    (bucket) => Number(bucket.gross) !== 0 || Number(bucket.refunds) !== 0,
  ));
}
