import { isDataApiIdentifier } from "@/lib/data-api/limits";

export const isSurveillanceSampleId = isDataApiIdentifier;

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
