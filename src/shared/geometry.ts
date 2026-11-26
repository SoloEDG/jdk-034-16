import type { Point } from './types';

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function centroid(points: Point[]): Point {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export const TAU = Math.PI * 2;

/** Convert degrees to a unit vector in SVG/screen coordinates (positive y is down). */
export function angleVector(angleDeg: number, magnitude = 1): Point {
  const radians = angleDeg * Math.PI / 180;
  return { x: Math.cos(radians) * magnitude, y: Math.sin(radians) * magnitude };
}

/** Polar angle in screen coordinates: 0=right, 90=down, -90=up. */
export function vectorAngle(vector: Point): number | null {
  if (Math.hypot(vector.x, vector.y) < 1e-9) return null;
  return Math.atan2(vector.y, vector.x) * 180 / Math.PI;
}

export function angleDistance(a: number, b: number): number {
  let delta = (a - b) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return Math.abs(delta);
}

export function round(value: number, digits = 1): number {
  const scale = 10 ** digits;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

export function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
