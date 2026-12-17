export function routeBounds(points: [number, number][]): [number, number, number, number] | undefined {
  if (points.length < 2 || points.length > 10000) return;
  let west = 180, east = -180, south = 90, north = -90;
  for (const [lon, lat] of points) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return;
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  const span = Math.max(east - west, north - south);
  if (!span || span >= 180) return;
  const margin = span / 10;
  return [Math.max(-180, west - margin), Math.max(-85, south - margin),
    Math.min(180, east + margin), Math.min(85, north + margin)];
}

export function routePairs(points: number[][]): points is [number, number][] {
  return points.length >= 2 && points.length <= 10000 && points.every(pair =>
    pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]));
}
