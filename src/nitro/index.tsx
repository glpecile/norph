import { useLayoutEffect, useMemo, useState } from 'react';
import { Text, View, type TextProps, type ViewSpec } from 'nitro-ui-renderer';
import { diffSegments, segmentText, type Segment } from '../diff';
import { transition, type Frame, type Row } from './motion';

export { diffSegments, segmentText, type Segment } from '../diff';

export interface MorphTextProps extends Pick<
  TextProps,
  'color' | 'font' | 'fontSize' | 'fontWeight' | 'lineHeight' | 'layout' | 'numberOfLines'
> {
  children: string | number;
  reduceMotion?: boolean;
}

const absolute = { position: 'absolute', left: 0, top: 0 } as const;

// An unconstrained absolute parent can give every probe a zero height on Android.
// Reserve space outside flex flow so neither the old nor the new line constrains it.
const measurementArea = { ...absolute, width: 16384, height: 2048 };
const measurementRow = { flexDirection: 'row', alignItems: 'flex-start', flexShrink: 0 } as const;

function probes(segments: Segment[]) {
  const labels = new Map<string, ViewSpec>();
  let prefix = '';
  const samples = segments.flatMap(({ string, id }) => {
    prefix += string;
    return [
      ['part:' + id, string],
      ['end:' + id, prefix],
    ] as const;
  });
  return {
    segments,
    render: (props: Omit<MorphTextProps, 'children'>) =>
      samples.map(([key, value]) => (
        <Text
          {...props}
          key={key}
          iosRenderer="core-text"
          numberOfLines={1}
          layout={{ flexShrink: 0 }}
          ref={(node) => {
            if (node) labels.set(key, node);
            else labels.delete(key);
          }}
        >
          {value}
        </Text>
      )),
    read() {
      const row: Row = { width: 0, height: 0, boxes: new Map() };
      for (const { id } of segments) {
        const box = labels.get('part:' + id)?.getFrame();
        const end = labels.get('end:' + id)?.getFrame();
        if (!box?.height || !end?.height) return;
        row.boxes.set(id, { x: Math.max(0, end.width - box.width), width: box.width });
        row.width = end.width;
        row.height = Math.max(row.height, box.height);
      }
      return row;
    },
  };
}

function valueOf(text: string) {
  return { text, segments: segmentText(text) };
}

export function MorphText({ children, layout, reduceMotion, numberOfLines, ...font }: MorphTextProps) {
  const text = String(children);
  const [shown, setShown] = useState(() => valueOf(text));
  const [frame, setFrame] = useState<Frame>();
  const plain = reduceMotion || numberOfLines != null;
  const change = useMemo(() => {
    if (plain || shown.text === text) return;
    const diff = diffSegments(shown.segments, text);
    return {
      before: probes(shown.segments.flatMap((s) => diff.splits.get(s.id) ?? [s])),
      after: probes(diff.segments),
    };
  }, [plain, shown, text]);

  useLayoutEffect(() => {
    if (!change) {
      if (shown.text !== text) setShown(valueOf(text));
      setFrame(undefined);
      return;
    }
    // NitroUI normally lays out before layout effects. Allow a deferred layout
    // a couple of refreshes, then fall back to the requested plain label.
    let attempts = 0;
    let handle: number | undefined;
    function measure() {
      if (!change) return;
      const { before, after } = change;
      const old = before.read();
      const next = after.read();
      if (!old || !next) {
        if (++attempts < 3) handle = requestAnimationFrame(measure);
        else setShown(valueOf(text));
        return;
      }
      const sample = transition(before.segments, after.segments, old, next, frame);
      const start = performance.now();
      setShown({ text, segments: after.segments });
      function tick() {
        const time = (performance.now() - start) / 400;
        if (time >= 1) return setFrame(undefined);
        setFrame(sample(time));
        handle = requestAnimationFrame(tick);
      }
      tick();
    }
    measure();
    return () => {
      if (handle != null) cancelAnimationFrame(handle);
    };
    // Start only on a new request. The running animation updates shown and frame itself.
  }, [text, plain]);

  if (plain)
    return (
      <Text {...font} layout={layout} iosRenderer="label" numberOfLines={numberOfLines}>
        {text}
      </Text>
    );
  return (
    <View layout={{ alignSelf: 'flex-start', ...layout }}>
      {frame ? (
        <View layout={{ width: frame.width, maxWidth: '100%', height: frame.height, overflow: 'hidden' }}>
          {frame.glyphs.map(({ segment, x, y, scale, opacity, width }) => (
            <View
              key={segment.id}
              layout={{ ...absolute, width: width + 1, height: frame.height }}
              style={{ translateX: x, scale, opacity }}
            >
              <Text {...font} iosRenderer="core-text" numberOfLines={1} style={{ translateY: y }}>
                {segment.string}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text {...font} iosRenderer="core-text" numberOfLines={1}>
          {shown.text}
        </Text>
      )}
      {change && (
        <View layout={measurementArea} style={{ opacity: 0 }} isUserInteractionEnabled={false}>
          <View layout={measurementRow}>{change.before.render(font)}</View>
          <View layout={measurementRow}>{change.after.render(font)}</View>
        </View>
      )}
    </View>
  );
}
