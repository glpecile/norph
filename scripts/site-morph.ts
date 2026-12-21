import { diffSegments, lcs, type Segment, segmentText } from '../src/diff';
import { type Box, planMoves } from '../src/plan';

const DURATION = 400;
const EASE = 'cubic-bezier(0.19, 1, 0.22, 1)';
const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)');

interface ParsedLine {
  text: string;
  html: string;
  classes: string[];
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Splits syntax-highlighted code HTML into lines, keeping each code unit's token class. */
function parseLines(html: string): ParsedLine[] {
  const host = document.createElement('div');
  host.innerHTML = html;
  const lines: { chars: string[]; classes: string[] }[] = [{ chars: [], classes: [] }];

  const walk = (node: Node, cls: string) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.textContent ?? '';
      for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        if (ch === '\n') {
          lines.push({ chars: [], classes: [] });
        } else {
          const line = lines[lines.length - 1];
          line.chars.push(ch);
          line.classes.push(cls);
        }
      }
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      const nextCls = el.className || cls;
      for (const child of el.childNodes) walk(child, nextCls);
    }
  };

  for (const child of host.childNodes) walk(child, '');

  return lines.map(({ chars, classes }) => ({
    text: chars.join(''),
    html: renderSlice(chars.join(''), classes, 0, chars.length),
    classes,
  }));
}

function renderSlice(text: string, classes: string[], start: number, end: number): string {
  let out = '';
  let i = start;
  while (i < end) {
    const cls = classes[i] ?? '';
    let j = i + 1;
    while (j < end && (classes[j] ?? '') === cls) j++;
    const chunk = escapeHtml(text.slice(i, j));
    out += cls ? `<span class="${cls}">${chunk}</span>` : chunk;
    i = j;
  }
  return out;
}

function segmentHtml(segment: Segment, classes: string[], start: number): string {
  const text = segment.string.replace(/\u00A0/g, ' ');
  return renderSlice(text, classes.slice(start, start + text.length), 0, text.length);
}

function lineSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const [matched] = lcs(Array.from(a), Array.from(b));
  return matched.length / Math.max(a.length, b.length);
}

interface LineOp {
  type: 'stay' | 'morph' | 'enter' | 'exit';
  from?: number;
  to?: number;
}

function planLines(oldLines: ParsedLine[], newLines: ParsedLine[]): LineOp[] {
  const [oldExact, newExact] = lcs(
    oldLines.map((l) => l.text),
    newLines.map((l) => l.text),
  );
  const ops: LineOp[] = [];
  let oi = 0;
  let ni = 0;

  const flushGap = (oEnd: number, nEnd: number) => {
    const oIndices: number[] = [];
    const nIndices: number[] = [];
    for (let i = oi; i < oEnd; i++) oIndices.push(i);
    for (let j = ni; j < nEnd; j++) nIndices.push(j);

    const pairedOld = new Set<number>();
    const pairedNew = new Set<number>();
    const pairs: [number, number][] = [];

    if (oIndices.length === 1 && nIndices.length === 1) {
      pairs.push([oIndices[0], nIndices[0]]);
      pairedOld.add(oIndices[0]);
      pairedNew.add(nIndices[0]);
    } else {
      for (const o of oIndices) {
        let best = -1;
        let bestScore = 0.25;
        for (const n of nIndices) {
          if (pairedNew.has(n)) continue;
          const score = lineSimilarity(oldLines[o].text, newLines[n].text);
          if (score > bestScore) {
            bestScore = score;
            best = n;
          }
        }
        if (best >= 0) {
          pairs.push([o, best]);
          pairedOld.add(o);
          pairedNew.add(best);
        }
      }
    }

    for (const o of oIndices) if (!pairedOld.has(o)) ops.push({ type: 'exit', from: o });
    for (const [from, to] of pairs) ops.push({ type: 'morph', from, to });
    for (const n of nIndices) if (!pairedNew.has(n)) ops.push({ type: 'enter', to: n });
  };

  for (let k = 0; k < oldExact.length; k++) {
    flushGap(oldExact[k], newExact[k]);
    ops.push({ type: 'stay', from: oldExact[k], to: newExact[k] });
    oi = oldExact[k] + 1;
    ni = newExact[k] + 1;
  }
  flushGap(oldLines.length, newLines.length);
  return ops;
}

function measureLine(probe: HTMLSpanElement, segments: Segment[]): Map<string, Box> {
  const boxes = new Map<string, Box>();
  let prefix = '';
  for (const segment of segments) {
    const text = segment.string.replace(/\u00A0/g, ' ');
    probe.textContent = text;
    const width = probe.getBoundingClientRect().width;
    prefix += text;
    probe.textContent = prefix;
    const end = probe.getBoundingClientRect().width;
    boxes.set(segment.id, { width, x: Math.max(0, end - width) });
  }
  return boxes;
}

function offsetsOf(segments: Segment[]): Map<string, number> {
  const map = new Map<string, number>();
  let offset = 0;
  for (const segment of segments) {
    map.set(segment.id, offset);
    offset += segment.string.length;
  }
  return map;
}

interface MorphPanel {
  pre: HTMLElement;
  code: HTMLElement;
  panel: HTMLElement;
  html: string;
  lines: ParsedLine[];
  segments: Segment[][];
  generation: number;
  animations: Animation[];
}

function createMorphPanel(panel: HTMLElement): MorphPanel {
  const pre = panel.querySelector('pre') as HTMLElement;
  const code = pre.querySelector('code') as HTMLElement;
  const html = code.innerHTML;
  const lines = parseLines(html);
  panel.dataset.copyText = lines.map((l) => l.text).join('\n');
  return {
    pre,
    code,
    panel,
    html,
    lines,
    segments: lines.map((l) => segmentText(l.text)),
    generation: 0,
    animations: [],
  };
}

function morphTo(state: MorphPanel, nextHtml: string) {
  if (nextHtml === state.html) return;

  for (const anim of state.animations) anim.cancel();
  state.animations = [];
  const gen = ++state.generation;

  const nextLines = parseLines(nextHtml);
  const nextPlain = nextLines.map((l) => l.text).join('\n');
  state.panel.dataset.copyText = nextPlain;

  if (REDUCE.matches) {
    state.html = nextHtml;
    state.lines = nextLines;
    state.segments = nextLines.map((l) => segmentText(l.text));
    state.pre.style.height = '';
    state.pre.style.overflowY = '';
    state.code.style.cssText = '';
    state.code.innerHTML = nextHtml;
    return;
  }

  const { pre, code } = state;
  const preStyle = getComputedStyle(pre);
  const padY = parseFloat(preStyle.paddingTop) + parseFloat(preStyle.paddingBottom);
  const lineHeight = parseFloat(preStyle.lineHeight) || parseFloat(preStyle.fontSize) * 1.6;
  const fromHeight = pre.getBoundingClientRect().height;
  const toContentHeight = nextLines.length * lineHeight;
  const toHeight = toContentHeight + padY;

  const probe = document.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:absolute;top:0;left:0;visibility:hidden;white-space:pre;pointer-events:none;';
  code.appendChild(probe);

  const ops = planLines(state.lines, nextLines);
  const nextSegments: Segment[][] = nextLines.map((l) => segmentText(l.text));

  let maxWidth = 0;
  for (const line of [...state.lines, ...nextLines]) {
    probe.textContent = line.text;
    maxWidth = Math.max(maxWidth, probe.getBoundingClientRect().width);
  }

  const fragment = document.createDocumentFragment();
  const reader = document.createElement('span');
  reader.className = 'sr-only';
  reader.textContent = nextPlain;
  fragment.appendChild(reader);

  const anims: Animation[] = [];
  const run = (el: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
    anims.push(el.animate(keyframes, { fill: 'both', ...options }));
  };

  const makeLayer = (html: string, extraStyle = '') => {
    const span = document.createElement('span');
    span.setAttribute('aria-hidden', 'true');
    span.style.cssText = `position:absolute;top:0;left:0;white-space:pre;${extraStyle}`;
    span.innerHTML = html;
    fragment.appendChild(span);
    return span;
  };

  // Vertical shift of the closest surviving line for entering/exiting lines.
  const lineShift = (targetIdx: number, isEnter: boolean) => {
    let bestDist = Infinity;
    let shift = 0;
    for (const op of ops) {
      if ((op.type === 'stay' || op.type === 'morph') && op.from != null && op.to != null) {
        const ref = isEnter ? op.to : op.from;
        const dist = Math.abs(ref - targetIdx);
        if (dist < bestDist) {
          bestDist = dist;
          shift = (isEnter ? op.from - op.to : op.to - op.from) * lineHeight;
        }
      }
    }
    return shift;
  };

  for (const op of ops) {
    if (op.type === 'stay' && op.from != null && op.to != null) {
      const fromY = op.from * lineHeight;
      const toY = op.to * lineHeight;
      const el = makeLayer(nextLines[op.to].html);
      if (fromY !== toY) {
        run(el, [{ transform: `translate3d(0,${fromY}px,0)` }, { transform: `translate3d(0,${toY}px,0)` }], {
          duration: DURATION,
          easing: EASE,
        });
      } else {
        el.style.transform = `translate3d(0,${toY}px,0)`;
      }
    } else if (op.type === 'enter' && op.to != null) {
      const toY = op.to * lineHeight;
      const fromY = toY + lineShift(op.to, true);
      const el = makeLayer(nextLines[op.to].html);
      run(el, [{ transform: `translate3d(0,${fromY}px,0)` }, { transform: `translate3d(0,${toY}px,0)` }], {
        duration: DURATION,
        easing: EASE,
      });
      run(el, [{ opacity: 0 }, { opacity: 1 }], {
        duration: DURATION * 0.5,
        delay: DURATION * 0.25,
        easing: 'linear',
      });
    } else if (op.type === 'exit' && op.from != null) {
      const fromY = op.from * lineHeight;
      const toY = fromY + lineShift(op.from, false);
      const el = makeLayer(state.lines[op.from].html);
      run(el, [{ transform: `translate3d(0,${fromY}px,0)` }, { transform: `translate3d(0,${toY}px,0)` }], {
        duration: DURATION,
        easing: EASE,
      });
      run(el, [{ opacity: 1 }, { opacity: 0 }], {
        duration: DURATION * 0.25,
        easing: 'linear',
      });
    } else if (op.type === 'morph' && op.from != null && op.to != null) {
      const oldLine = state.lines[op.from];
      const newLine = nextLines[op.to];
      const prevSegs = state.segments[op.from];
      const diff = diffSegments(prevSegs, newLine.text);
      const before = prevSegs.flatMap((s) => diff.splits.get(s.id) ?? [s]);
      const after = diff.segments;
      nextSegments[op.to] = after;

      const prevBoxes = measureLine(probe, before);
      const nextBoxes = measureLine(probe, after);
      const moves = planMoves(
        before.map((s) => s.id),
        after,
        prevBoxes,
        nextBoxes,
      );
      const prevOffsets = offsetsOf(before);
      const nextOffsets = offsetsOf(after);
      const fromY = op.from * lineHeight;
      const toY = op.to * lineHeight;

      for (const segment of before) {
        const move = moves.get(segment.id);
        if (move?.type !== 'exit') continue;
        const box = prevBoxes.get(segment.id)!;
        const el = makeLayer(segmentHtml(segment, oldLine.classes, prevOffsets.get(segment.id)!));
        if (move.origin != null) {
          el.style.transformOrigin = `${box.width / 2 + move.origin}px 50%`;
          run(
            el,
            [
              { transform: `translate3d(${box.x}px,${fromY}px,0) scale(1)` },
              { transform: `translate3d(${box.x}px,${toY}px,0) scale(0.8)` },
            ],
            { duration: DURATION, easing: EASE },
          );
          run(el, [{ opacity: 1 }, { opacity: 0 }], { duration: DURATION * 0.45, easing: 'linear' });
        } else {
          run(
            el,
            [
              { transform: `translate3d(${box.x}px,${fromY}px,0)` },
              { transform: `translate3d(${move.x}px,${toY}px,0)` },
            ],
            { duration: DURATION, easing: EASE },
          );
          run(el, [{ opacity: 1 }, { opacity: 0 }], { duration: DURATION * 0.25, easing: 'linear' });
        }
      }

      for (const segment of after) {
        const box = nextBoxes.get(segment.id)!;
        const move = moves.get(segment.id)!;
        const el = makeLayer(segmentHtml(segment, newLine.classes, nextOffsets.get(segment.id)!));
        if (move.type === 'stay') {
          const prevBox = prevBoxes.get(segment.id)!;
          if (prevBox.x !== box.x || fromY !== toY) {
            run(
              el,
              [
                { transform: `translate3d(${prevBox.x}px,${fromY}px,0)` },
                { transform: `translate3d(${box.x}px,${toY}px,0)` },
              ],
              { duration: DURATION, easing: EASE },
            );
          } else {
            el.style.transform = `translate3d(${box.x}px,${toY}px,0)`;
          }
        } else if (move.origin != null) {
          el.style.transformOrigin = `${box.width / 2 + move.origin}px 50%`;
          run(
            el,
            [
              { transform: `translate3d(${box.x}px,${fromY}px,0) scale(0.8)` },
              { transform: `translate3d(${box.x}px,${toY}px,0) scale(1)` },
            ],
            { duration: DURATION, easing: EASE },
          );
          run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: DURATION * 0.35, easing: 'linear' });
        } else {
          run(
            el,
            [
              { transform: `translate3d(${move.x}px,${fromY}px,0)` },
              { transform: `translate3d(${box.x}px,${toY}px,0)` },
            ],
            { duration: DURATION, easing: EASE },
          );
          run(el, [{ opacity: 0 }, { opacity: 1 }], {
            duration: DURATION * 0.5,
            delay: DURATION * 0.25,
            easing: 'linear',
          });
        }
      }
    }
  }

  probe.remove();

  code.innerHTML = '';
  code.style.position = 'relative';
  code.style.display = 'block';
  code.style.height = `${Math.max(fromHeight - padY, toContentHeight)}px`;
  code.style.minWidth = `${Math.ceil(maxWidth)}px`;
  code.appendChild(fragment);

  if (Math.abs(fromHeight - toHeight) > 0.5) {
    pre.style.overflowY = 'hidden';
    run(pre, [{ height: `${fromHeight}px` }, { height: `${toHeight}px` }], {
      duration: DURATION,
      easing: EASE,
    });
  }

  state.html = nextHtml;
  state.lines = nextLines;
  state.segments = nextSegments;
  state.animations = anims;

  Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => {
    if (state.generation !== gen) return;
    for (const anim of state.animations) anim.cancel();
    state.animations = [];
    pre.style.height = '';
    pre.style.overflowY = '';
    code.style.cssText = '';
    code.innerHTML = nextHtml;
  });
}

const platforms = document.querySelector<HTMLElement>('.platforms')!;
const platform = () => platforms.querySelector<HTMLInputElement>('input:checked')!.value;
const template = (id: string) => document.getElementById(id)!.innerHTML;
function updateNotes() {
  for (const item of document.querySelectorAll<HTMLElement>('[data-for]')) {
    item.hidden = !item.dataset.for!.split(' ').includes(platform());
  }
}
platforms.addEventListener('change', updateNotes);
updateNotes();

// Keep package manager and styling choices when switching platforms.
for (const list of document.querySelectorAll<HTMLElement>('[role="tablist"]')) {
  const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panelId = tabs[0]?.getAttribute('aria-controls');
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!panel) continue;
  const state = createMorphPanel(panel);

  const select = (tab: HTMLButtonElement) => {
    const target = platform();
    const usage = panelId === 'panel-use';
    const nitroUsage = usage && target === 'nitro';
    list.hidden = nitroUsage;
    if (nitroUsage) {
      panel.setAttribute('role', 'region');
      panel.setAttribute('aria-label', 'NitroUI example');
      panel.removeAttribute('aria-labelledby');
      morphTo(state, template('tpl-nitro'));
      return;
    }
    panel.setAttribute('role', 'tabpanel');
    panel.removeAttribute('aria-label');
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', tab.id);
    const id = tab.dataset.template!;
    let html = template(id);
    if (!usage && target === 'web') html += template('tpl-web');
    if (!usage && target === 'nitro') html = template(id.replace('tpl-', 'tpl-nitro-'));
    morphTo(state, html.trim());
  };

  const refresh = () => select(tabs.find(t => t.getAttribute('aria-selected') === 'true')!);
  platforms.addEventListener('change', refresh);
  refresh();

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      select(next);
      next.focus();
    });
  });
}
