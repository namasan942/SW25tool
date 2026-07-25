/** Pointy-top axial hex utilities. 1 hex ≈ 3m for SW2.5 hex combat. */

export const HEX_METERS = 3;

export type Axial = { q: number; r: number };

export function axialKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function hexDistance(a: Axial, b: Axial): number {
  const as = -a.q - a.r;
  const bs = -b.q - b.r;
  return Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(as - bs));
}

export function metersFromHexes(hexes: number): number {
  return hexes * HEX_METERS;
}

/** Round meters to nearest hex (half-up). */
export function hexesFromMeters(meters: number): number {
  return Math.round(meters / HEX_METERS);
}

export function hexNeighbors(q: number, r: number): Axial[] {
  const dirs = [
    { q: 1, r: 0 },
    { q: 1, r: -1 },
    { q: 0, r: -1 },
    { q: -1, r: 0 },
    { q: -1, r: 1 },
    { q: 0, r: 1 },
  ];
  return dirs.map((d) => ({ q: q + d.q, r: r + d.r }));
}

export function hexesInRange(origin: Axial, range: number): Axial[] {
  const result: Axial[] = [];
  for (let q = -range; q <= range; q++) {
    for (let r = Math.max(-range, -q - range); r <= Math.min(range, -q + range); r++) {
      result.push({ q: origin.q + q, r: origin.r + r });
    }
  }
  return result;
}

/** Convert offset (col,row) odd-r to axial for a rectangular map. */
export function offsetToAxial(col: number, row: number): Axial {
  const q = col - (row - (row & 1)) / 2;
  return { q, r: row };
}

export function axialToOffset(q: number, r: number): { col: number; row: number } {
  const col = q + (r - (r & 1)) / 2;
  return { col, row: r };
}

/** Pixel center for pointy-top hex. */
export function axialToPixel(q: number, r: number, size: number): { x: number; y: number } {
  const x = size * (Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r);
  const y = size * ((3 / 2) * r);
  return { x, y };
}

export function pixelToAxial(x: number, y: number, size: number): Axial {
  const q = ((Math.sqrt(3) / 3) * x - (1 / 3) * y) / size;
  const r = ((2 / 3) * y) / size;
  return axialRound(q, r);
}

export function axialRound(q: number, r: number): Axial {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  let rs = Math.round(s);
  const qDiff = Math.abs(rq - q);
  const rDiff = Math.abs(rr - r);
  const sDiff = Math.abs(rs - s);
  if (qDiff > rDiff && qDiff > sDiff) {
    rq = -rr - rs;
  } else if (rDiff > sDiff) {
    rr = -rq - rs;
  }
  return { q: rq, r: rr };
}

export function hexPolygonPoints(cx: number, cy: number, size: number): string {
  const points: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = ((60 * i - 30) * Math.PI) / 180;
    points.push(`${cx + size * Math.cos(angle)},${cy + size * Math.sin(angle)}`);
  }
  return points.join(' ');
}

/** Movement reach in hexes from mobility (m). limited≈1, normal=round(m/3), full=round(3m/3)=m in hex? */
export function mobilityHexes(mobilityM: number, mode: 'limited' | 'normal' | 'full'): number {
  if (mode === 'limited') return Math.max(1, hexesFromMeters(Math.min(3, mobilityM)));
  if (mode === 'normal') return Math.max(0, hexesFromMeters(mobilityM));
  return Math.max(0, hexesFromMeters(mobilityM * 3));
}
