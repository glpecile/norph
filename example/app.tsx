import { type ReactNode, useState } from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { MorphText } from '@glpecile/norph';

const PRESS_EASE = Easing.bezier(0.23, 1, 0.32, 1);
const FADE_EASE = Easing.bezier(0.25, 0.1, 0.25, 1);

// The site's palette in hex, since native has no oklch(): each hue at L 0.52
// (light) and L 0.8 (dark), at one share of its chroma ceiling.
const HUES = {
  violet: { light: '#8230d8', dark: '#c6b2ec' },
  green: { light: '#1c6b36', dark: '#6bd987' },
  amber: { light: '#82561c', dark: '#edb068' },
  blue: { light: '#1d5ea8', dark: '#9fc1ec' },
  pink: { light: '#b02978', dark: '#eda4c6' },
};

interface Amount {
  start: number;
  step: number;
  max: number;
  /** Decimal places a shuffle keeps. */
  places: number;
  format: (value: number) => string;
}

const count = new Intl.NumberFormat('en-US');
const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

// Each chip steps through its own values; the first press switches to it.
// A sample with an `amount` is a number that −, +, and Shuffle change.
const SAMPLES: { label: string; hue: { light: string; dark: string }; values?: string[]; amount?: Amount }[] = [
  { label: 'Episode', hue: HUES.violet, values: ['S01E04', 'S01E05', 'S01E06', 'S02E01'] },
  { label: 'Count', hue: HUES.green, amount: { start: 9, step: 1, max: 99_999, places: 0, format: count.format } },
  { label: 'Price', hue: HUES.amber, amount: { start: 1299.99, step: 1, max: 9_999, places: 2, format: price.format } },
  { label: 'Label', hue: HUES.blue, values: ['Show more', 'Show less'] },
  { label: 'Words', hue: HUES.pink, values: ['Mark as watched', 'Remove from watchlist'] },
];
const MAX_LENGTH = 24;

export default function App() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors =
    scheme === 'dark'
      ? { fg: '#ffffff', muted: '#a8a8a8', line: '#666666', fill: 'rgba(255,255,255,0.08)', rim: 'rgba(255,255,255,0.08)' }
      : { fg: '#0a0a0a', muted: '#5c5c5c', line: '#8a8a8a', fill: 'rgba(0,0,0,0.05)', rim: 'transparent' };
  const { width } = useWindowDimensions();
  // The longest text fits on one line: about 0.55 em per glyph at this weight.
  const fontSize = Math.min(48, Math.floor((width - 32) / (MAX_LENGTH * 0.55)));
  const [sample, setSample] = useState(0);
  const [step, setStep] = useState(0);
  const [value, setValue] = useState(0);
  const [typed, setTyped] = useState<string | null>(null);
  const { values, amount, hue } = SAMPLES[sample];
  const text = typed ?? (amount ? amount.format(value) : values![step % values!.length]);
  const tint = hue[scheme];
  const counting = amount != null && typed === null;

  const press = (index: number) => {
    setTyped(null);
    if (index === sample && typed === null) {
      if (amount) setValue(Math.min(amount.max, value + amount.step));
      else setStep(step + 1);
    } else {
      setSample(index);
      setStep(0);
      setValue(SAMPLES[index].amount?.start ?? 0);
    }
  };

  const shuffle = () => {
    if (!amount) return;
    const scale = 10 ** amount.places;
    setValue(Math.round(Math.random() * amount.max * scale) / scale);
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.stage, { height: fontSize * 1.5 }]}>
        <MorphText style={[styles.display, { color: tint, fontSize }]}>{text}</MorphText>
      </View>
      <View style={styles.chips}>
        {SAMPLES.map((item, index) => {
          const active = index === sample && typed === null;
          const hue = item.hue[scheme];
          return (
            <Pill
              key={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => press(index)}
              style={[styles.chip, { borderColor: active ? hue : colors.rim, backgroundColor: colors.fill }]}
            >
              <View style={[styles.dot, { backgroundColor: hue }]} />
              <Text style={[styles.chipText, { color: active ? hue : colors.fg }]}>{item.label}</Text>
            </Pill>
          );
        })}
      </View>
      {/* Keeps its space on text samples, so switching samples never shifts the layout. */}
      <View
        style={[styles.controls, !counting && styles.hidden]}
        aria-hidden={!counting}
      >
        <Control label="−" accessibilityLabel="Minus" color={colors} disabled={!counting || !amount || value - amount.step < 0} onPress={() => amount && setValue(value - amount.step)} />
        <Control label="+" accessibilityLabel="Plus" color={colors} disabled={!counting || !amount || value + amount.step > amount.max} onPress={() => amount && setValue(value + amount.step)} />
        <Control label="Shuffle" color={colors} disabled={!counting} onPress={shuffle} />
      </View>
      <TextInput
        value={typed ?? ''}
        onChangeText={setTyped}
        placeholder="Or type anything"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={MAX_LENGTH}
        style={[styles.input, { color: colors.fg, borderColor: colors.line }]}
      />
    </View>
  );
}

function Pill({
  accessibilityLabel,
  accessibilityState,
  disabled,
  onPress,
  style,
  children,
}: {
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
  disabled?: boolean;
  onPress: () => void;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));
  const press = (down: boolean) => {
    if (reduceMotion) opacity.set(withTiming(down ? 0.85 : 1, { duration: 100, easing: FADE_EASE }));
    else scale.set(withTiming(down ? 0.96 : 1, { duration: 160, easing: PRESS_EASE }));
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
      style={[styles.pillTarget, disabled && styles.disabled]}
    >
      <Animated.View style={[style, animated]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

function Control({
  label,
  accessibilityLabel,
  color,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  color: { fg: string; fill: string; rim: string };
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pill
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.control, { backgroundColor: color.fill, borderColor: color.rim }]}
    >
      <Text style={[styles.controlText, { color: color.fg }]}>{label}</Text>
    </Pill>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, padding: 16 },
  stage: { justifyContent: 'center', alignItems: 'center', alignSelf: 'stretch' },
  display: { fontWeight: '600', letterSpacing: -0.5, alignSelf: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 6 },
  pillTarget: { minHeight: 44, justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  chipText: { fontSize: 13 },
  controls: { flexDirection: 'row', gap: 8 },
  hidden: { opacity: 0, pointerEvents: 'none' },
  control: {
    minWidth: 44,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
  },
  controlText: { fontSize: 16 },
  disabled: { opacity: 0.4 },
  input: {
    width: 240,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
    textAlign: 'center',
  },
});
