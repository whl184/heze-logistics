export const directoryPhonePattern = /^(?:1[3-9]\d{9}|0530-?\d{7,8})$/;

export function stationDirectoryKey(station) {
  return [station.name, station.address, station.phone]
    .map((value) =>
      String(value || '').trim().replace(/[\s\-，,。·]/g, '').toLowerCase(),
    )
    .join('|');
}

export function isStationSourceUrl(value) {
  if (!value) return true;
  const match = /^https?:\/\/(\[[0-9a-f:]+\]|[^\s:/?#@\\]+)(?::(\d{1,5}))?(?:[/?#][^\s\\]*)?$/i.exec(value);
  if (!match || (match[2] && Number(match[2]) > 65535)) return false;
  if (typeof URL !== 'function') return true;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}
