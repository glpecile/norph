import { expect, test } from 'bun:test';
import { diffSegments, type Segment, segmentText } from '../diff';
import { ease, type Frame, transition } from './motion';

function row(segments: Segment[]) {
  return {
    width: segments.length * 10,
    height: 20,
    boxes: new Map(segments.map(({ id }, i) => [id, { x: i * 10, width: 10 }])),
  };
}

function change(from: Segment[], text: string, live?: Frame) {
  const { segments, splits } = diffSegments(from, text);
  const before = from.flatMap((s) => splits.get(s.id) ?? [s]);
  return { segments, sample: transition(before, segments, row(before), row(segments), live) };
}

test('glide follows the original cubic at its midpoint parameter', () => {
  expect(ease(0)).toBe(0);
  expect(ease(0.27875)).toBeCloseTo(0.875, 4);
  expect(ease(1)).toBe(1);
});

test('99 to 100 rolls in opposite directions and grows to the measured width', () => {
  const { sample } = change(segmentText('99'), '100');
  expect(sample(0).width).toBe(20);
  const frame = sample(0.1);
  expect(frame.glyphs.filter((g) => g.exiting && g.y > 0)).toHaveLength(2);
  expect(frame.glyphs.filter((g) => !g.exiting && g.y < 0)).toHaveLength(3);
  expect(sample(1).width).toBe(30);
  expect(
    sample(1)
      .glyphs.filter((g) => g.opacity)
      .map((g) => g.segment.string)
      .join(''),
  ).toBe('100');
});

test('unchanged digits stay on the baseline while the last digit rolls', () => {
  const { sample } = change(segmentText('123'), '124');
  for (const time of [0, 0.1]) {
    const unchanged = sample(time).glyphs.filter((g) => ['1', '2'].includes(g.segment.string));
    expect(unchanged.map((g) => g.y)).toEqual([0, 0]);
  }
});

test('a second update starts at the visible width and surviving digit positions', () => {
  const first = change(segmentText('99'), '100');
  const live = first.sample(0.1);
  const second = change(first.segments, '101', live).sample(0);
  expect(second.width).toBe(live.width);
  for (const g of live.glyphs.filter((g) => !g.exiting)) {
    const next = second.glyphs.find((n) => n.segment.id === g.segment.id)!;
    expect([next.x, next.y, next.opacity]).toEqual([g.x, g.y, g.opacity]);
  }
});

test('empty strings and grouped replacements settle without stale characters', () => {
  for (const [from, to] of [
    ['', 'Hello'],
    ['Reading', 'Completed'],
    ['123', ''],
  ]) {
    const { sample } = change(segmentText(from), to);
    expect(
      sample(1)
        .glyphs.filter((g) => g.opacity)
        .map((g) => g.segment.string)
        .join(''),
    ).toBe(to);
  }
});
