export async function hasActiveHoldOverlap(transaction, stationId, startAt, endAt) {
  const holds = await transaction.$queryRaw`
    SELECT "id"
    FROM "ReservationHold"
    WHERE "stationId" = ${stationId}
      AND "status" = 'ACTIVE'
      AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
      AND "startAt" < ${endAt}
      AND "endAt" > ${startAt}
    LIMIT 1
  `;
  return holds.length > 0;
}
