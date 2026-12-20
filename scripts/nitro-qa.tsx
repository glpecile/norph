// Copy to src/App.tsx in a fresh NitroUI app with the packed library installed.
import { useEffect, useRef, useState } from 'react';
import { Text, View, type ViewRef } from 'nitro-ui-renderer';
import { MorphText } from '@glpecile/norph/nitro';

export function App() {
  const counter = useRef<ViewRef>(null);
  const [step, setStep] = useState(0);
  const [report, setReport] = useState('Measuring…');
  useEffect(() => {
    let tick = 0;
    let widths = new Set<number>();
    let frame: number;
    function sample() {
      const width = counter.current?.getFrame().width;
      if (width) widths.add(width);
      frame = requestAnimationFrame(sample);
    }
    sample();
    const timer = setInterval(() => {
      tick = (tick + 1) % 40;
      if (tick === 20 || tick === 0) {
        const values = Array.from(widths);
        const passed = values.length >= 4 && Math.abs(values[0] - values[values.length - 1]) > 5;
        setReport((passed ? 'PASS' : 'FAIL') + ' · ' + values.length + ' widths');
        console.log('Norph widths', JSON.stringify(values));
        widths = new Set();
      }
      setStep(tick);
    }, 100);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
    };
  }, []);
  const flip = step >= 10 && step < 30;
  return (
    <View
      layout={{ flex: 1, padding: 32, justifyContent: 'center', gap: 20 }}
      style={{ background: 0xffffffff }}
    >
      <Text fontSize={18} iosRenderer="core-text" numberOfLines={1}>
        {report}
      </Text>
      <View ref={counter} layout={{ alignSelf: 'flex-start' }}>
        <MorphText fontSize={50} fontWeight="bold">
          {flip ? 100 : 99}
        </MorphText>
      </View>
      <MorphText fontSize={32}>{flip ? 'Completed' : 'Reading'}</MorphText>
      <MorphText fontSize={28}>{flip ? 'Hello 🇦🇷' : 'Hi 👋'}</MorphText>
      <MorphText fontSize={32}>{Math.min(step, 20)}</MorphText>
      <MorphText fontSize={22} reduceMotion>
        {flip ? 'Motion off 100' : 'Motion off 99'}
      </MorphText>
      <MorphText fontSize={22} numberOfLines={1}>
        {flip ? 'Plain 100' : 'Plain 99'}
      </MorphText>
    </View>
  );
}
