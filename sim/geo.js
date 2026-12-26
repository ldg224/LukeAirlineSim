// Distances, flight times and the Sun. Times are always passed in; nothing here reads a clock.
const rad = (deg) => (deg * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const wrap = (value, size) => ((value % size) + size) % size;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const countriesIn = (airports) => new Set(airports.map((a) => a.country)).size;

export function distanceKm(a, b, astro) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * astro.earthRadiusKm * Math.asin(Math.sqrt(h));
}

export function pointAt(from, bearingDeg, km, astro) {
  const d = km / astro.earthRadiusKm, b = rad(bearingDeg), lat = rad(from.lat);
  const lat2 = Math.asin(Math.sin(lat) * Math.cos(d) + Math.cos(lat) * Math.sin(d) * Math.cos(b));
  const lon2 = rad(from.lon) + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat), Math.cos(d) - Math.sin(lat) * Math.sin(lat2));
  return { lat: deg(lat2), lon: deg(lon2) };
}

export const flightHours = (km, aircraft, flying) => km / aircraft.cruiseKmh + flying.groundAndClimbHours;

// The spot on Earth where the Sun is overhead.
export function sunAt(ms, astro) {
  const days = ms / MS_PER_DAY - astro.epochDays;
  const line = ([start, perDay]) => start + perDay * days;
  const g = rad(line(astro.meanAnomaly));
  const lambda = rad(line(astro.meanLongitude) + astro.centre[0] * Math.sin(g) + astro.centre[1] * Math.sin(2 * g));
  const tilt = rad(astro.obliquity);
  const lat = deg(Math.asin(Math.sin(tilt) * Math.sin(lambda)));
  const rightAscension = deg(Math.atan2(Math.cos(tilt) * Math.sin(lambda), Math.cos(lambda)));
  const sidereal = line(astro.siderealHours) * astro.degreesPerHour;
  return { lat, lon: wrap(rightAscension - sidereal + 180, 360) - 180 };
}

export function isDaylight(place, sun) {
  const h = Math.sin(rad(place.lat)) * Math.sin(rad(sun.lat)) + Math.cos(rad(place.lat)) * Math.cos(rad(sun.lat)) * Math.cos(rad(place.lon - sun.lon));
  return h > 0;
}

// Latitude where day meets night at this longitude.
export const duskLatitude = (lon, sun) => deg(Math.atan(-Math.cos(rad(lon - sun.lon)) / Math.tan(rad(sun.lat))));
