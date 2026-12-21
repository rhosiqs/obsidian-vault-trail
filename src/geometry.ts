/** Shapes shared by the timeline and day view. */

export interface Impulse {
  /** Position along the axis, px. */
  y: number;
  /** Weight per lane. */
  w: Record<number, number>;
}

export interface ViolinOptions {
  laneCount: number;
  laneW: number;
  height: number;
  step: number;
  sigma: number;
  minW: number;
  maxW: number;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

/** Smoothed activity density per lane, sampled every `step` px. */
export function densities(imp: Impulse[], o: ViolinOptions, extraStops: number[] = []): { ys: number[]; dens: number[][]; max: number } {
  const ys: number[] = [];
  for (let y = 0; y < o.height; y += o.step) ys.push(y);
  ys.push(o.height);
  for (const s of extraStops) if (s > 0 && s < o.height && !ys.includes(s)) ys.push(s);
  ys.sort((a, b) => a - b);
  const dens: number[][] = [];
  let max = 0;
  const reach = o.sigma * 4;
  for (let l = 0; l < o.laneCount; l++) {
    const row = ys.map((y) => {
      let s = 0;
      for (const p of imp) {
        const w = p.w[l];
        if (!w) continue;
        const dy = y - p.y;
        if (dy > reach || dy < -reach) continue;
        s += w * Math.exp(-0.5 * (dy / o.sigma) ** 2);
      }
      return s;
    });
    for (const v of row) if (v > max) max = v;
    dens.push(row);
  }
  return { ys, dens, max };
}

/**
 * Width of a lane's violin at each sample. A quarter of the width follows "is there activity
 * here at all" (one small event already reaches it), the rest follows how busy it is compared
 * with the busiest point, so a quiet lane still shows its shape next to a very busy one.
 */
export function widths(dens: number[], max: number, o: ViolinOptions): number[] {
  const span = o.maxW - o.minW;
  return dens.map((v) => {
    if (max <= 0 || v <= 0) return o.minW;
    const presence = Math.min(1, v / PRESENCE_UNIT);
    return o.minW + span * (0.25 * presence + 0.75 * Math.pow(v / max, 0.7));
  });
}

/** Density of one small event at its centre; weights are 1 per small event. */
export const PRESENCE_UNIT = 0.6;

function smooth(pts: [number, number][]): string {
  let d = "";
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i];
    const n = pts[i + 1];
    d += ` Q${r1(p[0])} ${r1(p[1])} ${r1((p[0] + n[0]) / 2)} ${r1((p[1] + n[1]) / 2)}`;
  }
  const l = pts[pts.length - 1];
  return d + ` L${r1(l[0])} ${r1(l[1])}`;
}

/** Closed SVG path of a violin centred on cx, through points [y, width]. */
export function violinPath(cx: number, part: [number, number][]): string {
  if (part.length < 2) return "";
  const L: [number, number][] = part.map((p) => [cx - p[1] / 2, p[0]]);
  const R: [number, number][] = part.map((p): [number, number] => [cx + p[1] / 2, p[0]]).reverse();
  return `M${r1(L[0][0])} ${r1(L[0][1])}${smooth(L)} L${r1(R[0][0])} ${r1(R[0][1])}${smooth(R)} Z`;
}

/** Violin paths for every lane, split at `split` (rows above are "recent"). */
export function lanePaths(imp: Impulse[], o: ViolinOptions, split: number): { recent: string; older: string }[] {
  const { ys, dens, max } = densities(imp, o, [split]);
  const out: { recent: string; older: string }[] = [];
  for (let l = 0; l < o.laneCount; l++) {
    const w = widths(dens[l], max, o);
    const pts: [number, number][] = ys.map((y, i) => [y, w[i]]);
    const cx = l * o.laneW + o.laneW / 2;
    out.push({
      recent: violinPath(cx, pts.filter((p) => p[0] <= split)),
      older: violinPath(cx, pts.filter((p) => p[0] >= split)),
    });
  }
  return out;
}
