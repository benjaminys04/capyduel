import { CONFIG } from '../src/config.js';

const earthRadiusKm = 6371; // Mean radius for great-circle distances on a spherical Earth.

export function isRegion(value, config = CONFIG) {
  return typeof value === 'string' && Object.hasOwn(config.net.regions, value);
}

function coordinate(value, limit) {
  if (typeof value === 'string' && value.trim()) value = Number(value);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

function radians(degrees) {
  return degrees * Math.PI / 180;
}

function haversine([lat1, lon1], [lat2, lon2]) {
  const h = Math.sin(radians(lat2 - lat1) / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(radians(lon2 - lon1) / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function regionOf(cf, config = CONFIG) {
  const latitude = coordinate(cf?.latitude, 90);
  const longitude = coordinate(cf?.longitude, 180);
  if (latitude === null || longitude === null) return null;

  const location = [latitude, longitude];
  let nearest = null;
  let best = Infinity;
  for (const [region, point] of Object.entries(config.net.regions)) {
    const distance = haversine(location, point);
    if (distance < best) {
      nearest = region;
      best = distance;
    }
  }
  return nearest;
}

export function regionDistance(a, b, config = CONFIG) {
  if (a === b) return 0;
  const { regions } = config.net;
  return haversine(regions[a], regions[b]);
}

export function arenaRegion(first, second, config = CONFIG) {
  if (first === null) return second;
  if (second === null || first === second) return first;

  const hubs = config.net.regionHubs;
  const candidates = new Set([first, second, ...hubs].filter(region => hubs.includes(region)));
  let chosen = null;
  let best = Infinity;
  for (const hub of candidates) {
    const worst = Math.max(regionDistance(first, hub, config), regionDistance(second, hub, config));
    if (worst < best) {
      chosen = hub;
      best = worst;
    }
  }
  return chosen;
}
