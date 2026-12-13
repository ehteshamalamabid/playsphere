export async function lockPaymentRow(transaction, paymentId) {
  return transaction.$queryRaw`
    SELECT "id"
    FROM "Payment"
    WHERE "id" = ${paymentId}
    FOR UPDATE
  `;
}

export async function lockReservationRow(transaction, reservationId) {
  return transaction.$queryRaw`
    SELECT "id"
    FROM "Reservation"
    WHERE "id" = ${reservationId}
    FOR UPDATE
  `;
}

export async function lockSessionRow(transaction, sessionId) {
  return transaction.$queryRaw`
    SELECT "id"
    FROM "GamingSession"
    WHERE "id" = ${sessionId}
    FOR UPDATE
  `;
}

export async function lockHoldRow(transaction, holdId) {
  return transaction.$queryRaw`
    SELECT "id"
    FROM "ReservationHold"
    WHERE "id" = ${holdId}
    FOR UPDATE
  `;
}

export async function isPhase7SchemaReady(transaction) {
  const [result] = await transaction.$queryRaw`
    SELECT
      to_regclass('"ReservationHold"') IS NOT NULL
      AND to_regclass('"PaymentAllocation"') IS NOT NULL
      AND to_regclass('"PaymentAction"') IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'ReservationHold' AND column_name = 'requestKey'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'ReservationHold' AND column_name = 'guestAccessTokenHash'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'ReservationHold' AND column_name = 'categoryNameSnapshot'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Reservation' AND column_name = 'categoryNameSnapshot'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Payment' AND column_name = 'requestKey'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'GamingSession' AND column_name = 'billableBlocks'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'GamingSession' AND column_name = 'calculatedCharge'
      )
      AND to_regclass('"BusinessHours"') IS NOT NULL AS ready
  `;
  return result.ready;
}
