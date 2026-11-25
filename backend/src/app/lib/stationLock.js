export async function lockStationRow(transaction, stationId) {
  return transaction.$queryRaw`
    SELECT "id"
    FROM "Station"
    WHERE "id" = ${stationId}
    FOR UPDATE
  `;
}

export async function lockStationCategoryRow(transaction, categoryId) {
  return transaction.$queryRaw`
    SELECT "id"
    FROM "StationCategory"
    WHERE "id" = ${categoryId}
    FOR SHARE
  `;
}
