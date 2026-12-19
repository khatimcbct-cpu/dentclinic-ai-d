/** Keeps demo coordinates on land so markers never sit in the sea on the offline map. */
import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import countriesJson from './countries.json';

const dza = (countriesJson as unknown as FeatureCollection).features.find((f) => f.properties?.a3 === 'DZA');
const rings: number[][][] = !dza
  ? []
  : dza.geometry.type === 'Polygon'
    ? [(dza.geometry as Polygon).coordinates[0]]
    : (dza.geometry as MultiPolygon).coordinates.map((p) => p[0]);

function inRing(lng: number, lat: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const isOnLand = (lat: number, lng: number) => rings.some((r) => inRing(lng, lat, r));

/** Moves a coastal point inland (southwards) until it is on land, plus a small margin. */
export function toLand(lat: number, lng: number): { lat: number; lng: number } {
  if (!rings.length || isOnLand(lat, lng)) return { lat, lng };
  for (let i = 1; i <= 200; i++) {
    const la = lat - i * 0.001;
    if (isOnLand(la, lng)) return { lat: Number((la - 0.0015).toFixed(6)), lng };
  }
  return { lat, lng };
}
