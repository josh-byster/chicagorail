/** Turns track drawn as straight hops between points, as GTFS has it, into flowing curves */

type Point = [lon: number, lat: number];

const KM_PER_DEGREE = 111.2;

/**
 * The path with bends shorter than about `km` ironed out: points evenly along it, each averaged with
 * its neighbours. Both ends stay exactly where they are. It depends only on the track nearby, so
 * lines that share track still share it afterwards.
 */
export function smooth(path: readonly Point[], km: number): Point[] {
  if (path.length < 3) return [...path];
  // Kilometres either way, so distance means the same in every direction
  const squeeze = Math.cos((path[0][1] * Math.PI) / 180);
  const along = [0];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    along.push(along[i - 1] + Math.hypot((b[0] - a[0]) * squeeze, b[1] - a[1]) * KM_PER_DEGREE);
  }
  const total = along[along.length - 1];
  const last = Math.max(2, Math.ceil(total / (km / 3)));

  let segment = 1;
  const even = Array.from({ length: last + 1 }, (_, i): Point => {
    const at = (total * i) / last;
    while (segment < path.length - 1 && along[segment] < at) segment++;
    const [a, b] = [path[segment - 1], path[segment]];
    const t = (at - along[segment - 1]) / (along[segment] - along[segment - 1] || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });

  const step = total / last;
  const reach = Math.min(last, Math.ceil((3 * km) / step));
  const weights = Array.from({ length: reach + 1 }, (_, i) => Math.exp(-((i * step) ** 2) / (2 * km ** 2)));
  /** Past an end, the path carries on as its own mirror image through that end, which pins the end in place */
  const sample = (i: number): Point => {
    const end = i < 0 ? 0 : i > last ? last : null;
    if (end === null) return even[i];
    const mirrored = even[2 * end - i];
    return [2 * even[end][0] - mirrored[0], 2 * even[end][1] - mirrored[1]];
  };
  return even.map((_, i): Point => {
    let [lon, lat, weight] = [0, 0, 0];
    for (let k = -reach; k <= reach; k++) {
      const w = weights[k < 0 ? -k : k];
      const p = sample(i + k);
      lon += p[0] * w;
      lat += p[1] * w;
      weight += w;
    }
    return [lon / weight, lat / weight];
  });
}
