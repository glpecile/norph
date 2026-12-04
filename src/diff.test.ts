import { describe, expect, test } from 'bun:test';

import { diffSegments, lcs, segmentText } from './diff';
import { planMoves } from './plan';

/** For each new segment, the index of the old segment it keeps, or `null` when it enters. */
function kept(from: string, to: string) {
  const previous = segmentText(from);
  const { segments } = diffSegments(previous, to);
  return segments.map((segment) => {
    const index = previous.findIndex((old) => old.id === segment.id);
    return index === -1 ? null : index;
  });
}

describe('diffSegments', () => {
  test('same text keeps every segment', () => {
    expect(kept('Show more', 'Show more')).toEqual([0, 1, 2]);
  });

  test('an episode step keeps every glyph but the changed one, which fades', () => {
    expect(kept('S01E04', 'S01E05')).toEqual([0, 1, 2, 3, 4, null]);
    expect(diffSegments(segmentText('S01E04'), 'S01E05').segments.at(-1)?.kind).toBeUndefined();
  });

  test('a count matches digits by place value, so a carry rolls every changed digit', () => {
    expect(kept('9', '10')).toEqual([null, null]);
    expect(kept('99', '100')).toEqual([null, null, null]);
    expect(kept('10', '11')).toEqual([0, null]);
    expect(diffSegments(segmentText('9'), '10').segments.map((segment) => segment.kind)).toEqual([
      'digit',
      'digit',
    ]);
  });

  test('a number aligns on the decimal point', () => {
    expect(kept('1.5', '12.5')).toEqual([0, null, 1, 2]);
  });

  test('a swapped word enters whole beside the words it keeps', () => {
    expect(kept('Show more', 'Show less')).toEqual([0, 1, null]);
  });

  test('a no-break space separates words, so a formatted price keeps its digits', () => {
    expect(kept('1,156.11\u00A0€', '1,198.40\u00A0€')).toEqual([0, 1, 2, null, null, 5, null, null, 8, 9]);
  });

  test('a word cut into letters again never repeats an id its earlier letters hold', () => {
    const texts = {
      react: "import { TextMorph } from 'torph/react' <TextMorph>Hello world</TextMorph>",
      vanilla:
        "import { TextMorph } from 'torph' const textmorph = new TextMorph({ element: document.getElementById('morph'), // options }); textmorph.update('Hello world');",
      svelte: "import { TextMorph } from 'torph/svelte' <TextMorph text=\"Hello world\"/>",
      vue: 'import { TextMorph } from \'torph/vue\' <template> <TextMorph :text="Hello world" /> </template> <script setup> import { TextMorph } from "torph/vue"; </script>',
    };
    let segments = segmentText(texts.react);
    for (const name of ['vanilla', 'svelte', 'vanilla', 'vue', 'vanilla', 'svelte', 'vanilla', 'svelte'] as const) {
      segments = diffSegments(segments, texts[name]).segments;
      expect(new Set(segments.map((segment) => segment.id)).size).toBe(segments.length);
    }
  });

  test('a single-grapheme morphed word keeps its id reserved from later words', () => {
    const first = diffSegments(segmentText('a a'), 'a ab a-2').segments;
    expect(new Set(first.map((segment) => segment.id)).size).toBe(first.length);

    let segments = segmentText('ac ac');
    for (const next of ['ab ac', 'b ac', 'bc ab']) {
      segments = diffSegments(segments, next).segments;
      expect(new Set(segments.map((segment) => segment.id)).size).toBe(segments.length);
    }
  });

  test('a fresh word never collides with a space id from the previous text', () => {
    expect(kept('a b', 'space-1')).toEqual([null]);
  });

  test('splits by grapheme, so an emoji sequence stays one glyph', () => {
    expect(segmentText('忍🍿👨‍👩‍👧🇦🇷e\u0301👍🏽').map((segment) => segment.string)).toEqual([
      '忍',
      '🍿',
      '👨‍👩‍👧',
      '🇦🇷',
      'e\u0301',
      '👍🏽',
    ]);
    expect(diffSegments(segmentText('a👍🏽'), 'b👍🏽').segments.map((segment) => segment.string)).toEqual(['b', '👍🏽']);
  });
});

describe('lcs', () => {
  test('matches a full table on random input', () => {
    const table = (a: string[], b: string[]) => {
      const t = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
      for (let i = a.length - 1; i >= 0; i--)
        for (let j = b.length - 1; j >= 0; j--)
          t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
      return t[0][0];
    };
    let seed = 1;
    const next = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000);
    const random = () => Array.from({ length: Math.floor(next() * 9) }, () => 'abc'[Math.floor(next() * 3)]);
    for (let run = 0; run < 2000; run++) {
      const a = random();
      const b = random();
      const [from, to] = lcs(a, b);
      expect(from.length).toBe(table(a, b));
      from.forEach((index, k) => expect(a[index]).toBe(b[to[k]]));
    }
  });
});

describe('planMoves', () => {
  test('an entering segment rides in with the neighbour before it', () => {
    const box = (x: number) => ({ x, width: 10 });
    const before = segmentText('a b');
    const { segments } = diffSegments(before, 'xa b c');
    const previous = new Map(before.map((segment, index) => [segment.id, box(index * 10)]));
    const next = new Map(segments.map((segment, index) => [segment.id, box(index * 10)]));
    // "b" moves from 20 to 30, so "c" starts 10 short of its slot at 50.
    const moves = planMoves(
      before.map((segment) => segment.id),
      segments,
      previous,
      next,
    );
    const last = segments.at(-1)!;
    expect(moves.get(last.id)).toEqual({ type: 'enter', x: 40 });
  });
});
