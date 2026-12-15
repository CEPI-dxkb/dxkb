export function isSurveillanceSampleId(value: string): boolean {
  return value.length > 0 && value.length <= 1_000;
}

export function formatSourceDate(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  if (!month) return year;
  if (!day) return `${year}-${month}`;
  return `${year}-${month}-${day}`;
}

export function formatCoordinates(
  latitude: string | number | null | undefined,
  longitude: string | number | null | undefined,
): string | null {
  const normalizedLatitude =
    typeof latitude === "string" ? latitude.trim() : latitude;
  const normalizedLongitude =
    typeof longitude === "string" ? longitude.trim() : longitude;
  if (
    normalizedLatitude == null ||
    normalizedLongitude == null ||
    normalizedLatitude === "" ||
    normalizedLongitude === ""
  ) {
    return null;
  }
  const lat = Number(normalizedLatitude);
  const lon = Number(normalizedLongitude);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  function coordinate(
    source: string | number,
    value: number,
    positive: string,
    negative: string,
  ) {
    const precision = String(source).trim().replace(/^[+-]/, "");
    return `${precision}° ${value < 0 ? negative : positive}`;
  }
  return `${coordinate(normalizedLatitude, lat, "N", "S")}, ${coordinate(normalizedLongitude, lon, "E", "W")}`;
}
