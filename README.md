# norph

Text that morphs into its next value, on iOS, Android, and web. It is a
Reanimated port of [torph](https://github.com/lochie/torph)'s React component.
React Native and web use Reanimated. NitroUI has a separate renderer that shares the same text matching and movement planning.

[Try the live demo](https://norph.glpecile.xyz).

## Install

In an Expo app, `expo install` picks the Reanimated version that matches your SDK:

```sh
npx expo install @glpecile/norph react-native-reanimated react-native-worklets   # npm
bunx expo install @glpecile/norph react-native-reanimated react-native-worklets  # bun
pnpm expo install @glpecile/norph react-native-reanimated react-native-worklets  # pnpm
```

Outside Expo, add the same three packages with your package manager.

## Use

```tsx
import { MorphText } from '@glpecile/norph';

<MorphText className="text-2xl text-foreground self-start">{count}</MorphText>;
```

## NitroUI

In a NitroUI app, run `bun add @glpecile/norph` and import the dedicated entry point.
It uses React and `nitro-ui-renderer` from the app. No Reanimated, Worklets,
React Native or additional native module is needed.

```tsx
import { MorphText } from '@glpecile/norph/nitro';

<MorphText fontSize={24} fontWeight="bold" color={0x222222ff}>
  {count}
</MorphText>
```

Use NitroUI's `font`, `fontSize`, `fontWeight`, `lineHeight` and `color` props for
the text and `layout` for the outer view. The view defaults to `alignSelf: 'flex-start'`.
Pass `reduceMotion` from your app's motion preference or set `numberOfLines` to
render plain text. NitroUI does not automatically detect reduced motion here.
Use plain text for screen reader mode, since animated labels can expose individual
segments to assistive technology. Keep labels short. Each update measures text
prefixes and the animation updates the React view tree on display frames.

## React Native behavior

- Words and characters that the old and new text share slide to their new
  places. New ones fade in, dropped ones fade out, and the box animates its
  width. As in torph 0.2.0, text does not scale; a long run that is replaced
  as a whole still shrinks and grows as one block.
- Glyphs move to the places the plain text has, kerning included, so the text
  does not jump when the morph ends. Emoji sequences and flags stay one glyph.
- Numbers match digits by place value and align on the decimal point. A
  changed digit rolls in a clipped slot. Other characters crossfade. A
  no-break space separates words, so `1.156,11 €` keeps its digits.
- The first render does not animate. At rest, and with reduced motion or
  `numberOfLines`, it renders one plain `Text`.
- Screen readers read the whole string once.
- Timing is torph's: 400 ms on `cubic-bezier(0.19, 1, 0.22, 1)`.

## React Native props

| Prop | Type | |
| --- | --- | --- |
| `children` | `string \| number` | The current text. |
| `className` | `string` | Text classes reach every glyph. Layout classes reach the outer box. Needs an app that resolves `className` on core components, such as Uniwind. |
| `style` | `TextStyle` | Split the same way as `className`. |
| `numberOfLines` | `number` | Opts out of the morph. |

## Limits

- One line. The text never wraps: at rest, text too long for its box ends in
  an ellipsis. Newlines are not supported.
- While it morphs, the text sits at the start edge. Shrink-wrap it
  (`alignSelf`) when alignment matters.
- While it morphs, the glyphs are clipped at the sides of the box, so text
  too long for its box is cut at the edge until the ellipsis shows.
- On iOS and Android, layout rounds each measured width to the device pixel
  grid, so a glyph can end a fraction of a point from its place at rest.
- Glyphs keep the font's kerning while they move, but a ligature such as `fi`
  shows as separate letters until the morph ends.
- Unlike torph, the digit slot has a hard edge (no gradient mask) and a morph
  that is interrupted does not carry its velocity over.

## React Native peer dependencies

`react`, `react-native`, `react-native-reanimated` 4, and `react-native-worklets`.
The package ships TypeScript source for Metro to compile.

## Develop

`bun test` runs the diff tests and `bun run typecheck` checks types. The demo
lives in `example/`: `cd example && bun install && bun web` runs it, and
`bun run export` builds it into `site/demo/` for the site in `site/`.
`bun run deploy` builds the demo and deploys the site to norph.glpecile.xyz.

## License

MIT. Includes code from torph, copyright (c) 2025 Lochie Axon.
