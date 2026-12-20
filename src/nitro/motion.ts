import type { Segment } from '../diff';
import { type Box, planMoves } from '../plan';

export interface Row {
  boxes: Map<string, Box>;
  width: number;
  height: number;
}

interface Pose {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

interface Glyph extends Pose {
  segment: Segment;
  width: number;
  exiting: boolean;
}

export interface Frame {
  width: number;
  height: number;
  glyphs: Glyph[];
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const cubic = (t: number, a: number, b: number) => 3 * (1 - t) * t * ((1 - t) * a + t * b) + t ** 3;

// Invert the x coordinate of cubic-bezier(.19, 1, .22, 1) once per frame.
export function ease(time: number) {
  if (time <= 0 || time >= 1) return time;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (cubic(mid, 0.19, 0.22) < time) lo = mid;
    else hi = mid;
  }
  return 1 - (1 - (lo + hi) / 2) ** 3;
}

export function transition(before: Segment[], after: Segment[], old: Row, next: Row, live?: Frame) {
  const moves = planMoves(
    before.map((s) => s.id),
    after,
    old.boxes,
    next.boxes,
  );
  const current = new Map(live?.glyphs.filter((g) => !g.exiting).map((g) => [g.segment.id, g]));
  const height = Math.max(old.height, next.height);
  const width = live?.width ?? old.width;
  const tracks = [...before.filter((s) => moves.get(s.id)?.type === 'exit'), ...after].map((segment) => {
    const { id, kind } = segment;
    const move = moves.get(id)!;
    const exiting = move.type === 'exit';
    const box = (exiting ? old : next).boxes.get(id)!;
    const rest = { x: box.x, y: 0, scale: 1, opacity: 1 };
    const grouped = move.type !== 'stay' && move.origin != null;
    const edge = {
      x: move.type === 'stay' ? old.boxes.get(id)!.x : move.x + (move.origin ?? 0) * 0.2,
      y: kind && !grouped && move.type !== 'stay' ? (exiting || kind === 'symbol' ? height : -height) : 0,
      scale: grouped ? 0.8 : 1,
      opacity: move.type === 'stay' ? 1 : 0,
    };
    const from = current.get(id) ?? (exiting ? rest : edge);
    const to = exiting ? edge : rest;
    const duration = exiting
      ? kind || grouped
        ? 0.45
        : 0.25
      : grouped
        ? 0.35
        : kind || move.type === 'stay'
          ? 0.25
          : 0.5;
    const delay = duration === 0.5 ? 0.25 : 0;
    return (time: number, t: number): Glyph => ({
      segment,
      exiting,
      width: box.width,
      x: mix(from.x, to.x, t),
      y: mix(from.y, to.y, t),
      scale: mix(from.scale, to.scale, t),
      opacity: mix(from.opacity, to.opacity, Math.min(1, Math.max(0, (time - delay) / duration))),
    });
  });
  return (time: number): Frame => {
    const t = ease(time);
    return {
      width: mix(width, next.width, t),
      height,
      glyphs: tracks.map((track) => track(time, t)),
    };
  };
}
