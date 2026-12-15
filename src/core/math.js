export const EPSILON = 1e-6; // Geometric tolerance in world units (SPEC 1).

const fullTurn = 2 * Math.PI;

export function wrap(angle) {
  const a = angle % fullTurn;
  if (a <= -Math.PI) return a + fullTurn;
  if (a > Math.PI) return a - fullTurn;
  return a || 0; // Avoid storing negative zero across a JSON round trip.
}

export function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(value, max));
}

export function magnitude(x, y) {
  return Math.sqrt(x * x + y * y);
}

export function distance(a, b) {
  return magnitude(b.x - a.x, b.y - a.y);
}
