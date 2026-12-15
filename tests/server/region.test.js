import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { arenaRegion, isRegion, regionDistance, regionOf } from '../../server/region.js';

test('isRegion accepts only string keys owned by the configured map', () => {
  for (const key of Object.keys(CONFIG.net.regions)) assert.equal(isRegion(key), true);
  for (const value of ['unknown', 'toString', '__proto__', null, undefined, 1, ['wnam'], {}, Symbol()]) {
    assert.equal(isRegion(value), false);
  }
});

test('regionOf maps city coordinates supplied as strings or numbers', () => {
  const cities = [
    ['San Francisco', 37.7804, -122.42, 'wnam'],
    ['New York', 40.71, -74.01, 'enam'],
    ['London', 51.51, -0.13, 'weur'],
    ['Paris', 48.86, 2.35, 'weur'],
    ['Warsaw', 52.23, 21.01, 'eeur'],
    ['Tokyo', 35.68, 139.69, 'apac-ne'],
    ['Seoul', 37.57, 126.98, 'apac-ne'],
    ['Singapore', 1.29, 103.85, 'apac-se'],
    ['Sydney', -33.87, 151.21, 'oc'],
    ['São Paulo', -23.55, -46.63, 'sam'],
    ['Johannesburg', -26.2, 28.05, 'afr'],
    ['Dubai', 25.2, 55.27, 'me'],
  ];
  for (const [city, latitude, longitude, key] of cities) {
    assert.equal(regionOf({ latitude, longitude }), key, city);
    assert.equal(regionOf({ latitude: latitude.toFixed(5), longitude: String(longitude) }), key, city);
  }
});

test('regionOf ignores other request fields and accepts the coordinate boundaries', () => {
  const cf = {
    latitude: '0', longitude: 0,
    get country() { assert.fail('read country'); },
    get colo() { assert.fail('read colo'); },
  };
  assert.ok(isRegion(regionOf(cf)));
  for (const latitude of [-90, 90]) {
    for (const longitude of [-180, 180]) assert.ok(isRegion(regionOf({ latitude, longitude })));
  }
});

test('regionOf rejects missing, empty, nonnumeric, nonfinite and out-of-range coordinates', () => {
  for (const cf of [undefined, null, {}, { longitude: 0 }, { latitude: 0 }]) assert.equal(regionOf(cf), null);
  for (const value of [undefined, null, '', ' \t ', false, true, [], [0], {}, Symbol(), 1n,
    NaN, 'NaN', '12north', '1e400', Infinity, -Infinity, 'Infinity']) {
    assert.equal(regionOf({ latitude: value, longitude: 0 }), null);
    assert.equal(regionOf({ latitude: 0, longitude: value }), null);
  }
  for (const latitude of [-90.001, '90.001']) assert.equal(regionOf({ latitude, longitude: 0 }), null);
  for (const longitude of ['-180.001', 180.001]) assert.equal(regionOf({ latitude: 0, longitude }), null);
});

test('regionDistance is symmetric in kilometres and zero on the diagonal', () => {
  const keys = Object.keys(CONFIG.net.regions);
  for (const a of keys) {
    assert.equal(regionDistance(a, a), 0);
    for (const b of keys) assert.equal(regionDistance(a, b), regionDistance(b, a));
  }
  const coastToCoast = regionDistance('wnam', 'enam');
  assert.ok(coastToCoast > 3000 && coastToCoast < 5000);
});

test('arenaRegion preserves known and shared regions, including non-hubs', () => {
  assert.equal(arenaRegion(null, null), null);
  for (const key of Object.keys(CONFIG.net.regions)) {
    assert.equal(arenaRegion(null, key), key);
    assert.equal(arenaRegion(key, null), key);
    assert.equal(arenaRegion(key, key), key);
  }
});

test('arenaRegion favours the waiting hub on ties and a fair middle hub otherwise', () => {
  assert.equal(arenaRegion('wnam', 'enam'), 'wnam');
  assert.equal(arenaRegion('enam', 'wnam'), 'enam');
  assert.equal(arenaRegion('wnam', 'weur'), 'enam');
  assert.ok(CONFIG.net.regionHubs.includes(arenaRegion('sam', 'weur')));
});

test('custom points span the date line and custom hubs break ties in candidate order', () => {
  const regions = { west: [0, 179], east: [0, -177], north: [1, -179], south: [-1, -179], far: [0, 0] };
  const config = { net: { regions, regionHubs: ['far', 'south', 'north'] } };
  assert.equal(isRegion('west', config), true);
  assert.equal(isRegion('wnam', config), false);
  assert.equal(regionOf({ latitude: 0, longitude: -180 }, config), 'west');
  const distance = regionDistance('west', 'east', config);
  assert.ok(distance > 444 && distance < 446);
  assert.equal(arenaRegion('west', 'east', config), 'south');
  // Only the second player is a hub. The other hub ties it for worst distance.
  const tie = { net: { regions: { a: [0, 0], b: [0, 10], c: [0, 0] }, regionHubs: ['c', 'b'] } };
  assert.equal(arenaRegion('a', 'b', tie), 'b');
});
