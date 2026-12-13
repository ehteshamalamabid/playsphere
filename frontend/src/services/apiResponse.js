function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readCollection(response, key, label) {
  const items = response?.data?.data?.[key];
  if (response?.data?.status !== 'success' || !Array.isArray(items)) {
    throw new Error(`The API returned an invalid ${label} response.`);
  }
  return items;
}

export function readEntity(response, key, label) {
  const entity = response?.data?.data?.[key];
  if (response?.data?.status !== 'success' || !isRecord(entity)) {
    throw new Error(`The API returned an invalid ${label} response.`);
  }
  return entity;
}

export function readData(response, label) {
  const data = response?.data?.data;
  if (response?.data?.status !== 'success' || !isRecord(data)) {
    throw new Error(`The API returned an invalid ${label} response.`);
  }
  return data;
}
