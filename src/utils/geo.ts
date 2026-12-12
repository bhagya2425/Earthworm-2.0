import type { GeoPoint, PolygonPoint } from '../types';

const EARTH_RADIUS_M = 6378137;

/**
 * Extract real geographic { lat, lng } polygon vertices from stored points.
 * Falls back to a small parcel around (fallbackLat, fallbackLng) if legacy { x, y } points exist.
 */
export function extractGeoPoints(
  points: PolygonPoint[] | undefined,
  fallbackLat = 12.5244,
  fallbackLng = 76.895
): GeoPoint[] {
  if (points && points.length > 0) {
    const geo = points
      .filter(
        (p): p is { lat: number; lng: number } =>
          typeof p.lat === 'number' && typeof p.lng === 'number'
      )
      .map((p) => ({
        lat: Number(p.lat.toFixed(6)),
        lng: Number(p.lng.toFixed(6)),
      }));
    if (geo.length > 0) {
      return geo;
    }
  }
  const d = 0.0012;
  return [
    { lat: Number((fallbackLat + d).toFixed(6)), lng: Number((fallbackLng - d).toFixed(6)) },
    { lat: Number((fallbackLat + d).toFixed(6)), lng: Number((fallbackLng + d).toFixed(6)) },
    { lat: Number((fallbackLat - d).toFixed(6)), lng: Number((fallbackLng + d).toFixed(6)) },
    { lat: Number((fallbackLat - d).toFixed(6)), lng: Number((fallbackLng - d).toFixed(6)) },
  ];
}

export function computePolygonCentroid(points: GeoPoint[]): GeoPoint | null {
  if (points.length === 0) return null;
  const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
  const lng = points.reduce((sum, p) => sum + p.lng, 0) / points.length;
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

/**
 * Compute geodesic polygon area in Hectares using spherical excess approximation
 * (accurate for agricultural farm parcels worldwide).
 */
export function computeGeodesicAreaHectares(points: GeoPoint[]): number {
  if (points.length < 3) return 0;
  const rad = (deg: number) => (deg * Math.PI) / 180;

  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    area +=
      rad(p2.lng - p1.lng) *
      (2 + Math.sin(rad(p1.lat)) + Math.sin(rad(p2.lat)));
  }

  const sqMeters = Math.abs((area * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
  return Number((sqMeters / 10000).toFixed(2));
}

export function hectaresToAcres(ha: number): number {
  return Number((ha * 2.47105).toFixed(2));
}

export function formatCoordinates(lat: number, lng: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

export function parseCoordinatesString(
  coords: string | undefined
): GeoPoint | null {
  if (!coords) return null;
  const matches = [
    ...coords.toUpperCase().matchAll(/(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?/g),
  ];
  if (matches.length < 2) return null;
  let lat = Number.parseFloat(matches[0][1]);
  if (matches[0][2] === 'S') lat = -Math.abs(lat);
  let lng = Number.parseFloat(matches[1][1]);
  if (matches[1][2] === 'W') lng = -Math.abs(lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return { lat, lng };
}
