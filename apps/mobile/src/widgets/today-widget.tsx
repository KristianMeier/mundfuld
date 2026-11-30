import { Gauge, HStack, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  padding,
  privacySensitive,
  shapes,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
// Relative imports only: the build-time layout registry (expo-widgets' initialLayout) bundles
// this file with a resolver that turns every package/alias import into an empty module.
import { da } from '../i18n/da';
import type { WidgetProps } from '../lib/widget-data';

/**
 * The "I dag" widget (DESIGN-APP.md "Native-only features" 1), rendered by the expo-widgets
 * extension (bundle id app.mundfuld.widget, App Group group.app.mundfuld – app.json).
 *
 * The function below is serialised by babel-preset-expo (the 'widget' directive) and runs in
 * the widget extension, so it may not use hooks, imports or anything declared outside it:
 * all texts and numbers come in as props (src/lib/widget-data.ts), and the brand colours
 * (src/theme/tokens.ts: plate, plateInk, plateMuted, plateRing) are repeated inside.
 *
 * - systemSmall: calorie ring with "kcal tilbage" (or the eaten kcal without a target) + protein.
 * - systemMedium: the same, plus a "Log mad" button → mundfuld://log?mode=voice.
 * - accessoryCircular / accessoryRectangular / accessoryInline: Lock Screen.
 * Tapping anywhere else opens the app (widgetURL).
 *
 * Every kcal/protein number and gauge is `privacySensitive()`: WidgetKit redacts them while the
 * phone is locked (Lock Screen, and the Home Screen when "Allow access when locked" is off), so
 * health data is not readable on a locked phone. Labels and the "Log mad" button stay visible.
 * The VoiceOver sentence with the numbers (`props.summary`) sits only on privacy-sensitive views
 * (`spoken` below), never on the whole widget – a label on the root would read today's kcal
 * aloud on a locked phone. Signed out, the root carries the (number-free) text.
 */
const TodayWidget = (props: WidgetProps, environment: WidgetEnvironment) => {
  'widget';
  const plate = '#163f36';
  const ink = '#f2f8f5';
  const muted = '#a8c6bc';
  const ring = '#7fd8c0';
  const family = environment.widgetFamily ?? 'systemSmall';
  const lockScreen = family.startsWith('accessory');
  const root = [
    widgetURL(props.openUrl),
    containerBackground(lockScreen ? 'clear' : plate, 'widget'),
  ];
  // The numbers as one VoiceOver sentence – only together with privacySensitive().
  const spoken = [accessibilityLabel(props.summary), privacySensitive()];

  if (!props.signedIn) {
    const signedOut = [...root, accessibilityLabel(props.summary)];
    if (family === 'accessoryInline')
      return <Text modifiers={signedOut}>{props.signedOutText}</Text>;
    return (
      <VStack modifiers={signedOut}>
        <Text
          modifiers={[
            font({ textStyle: 'headline' }),
            foregroundStyle(lockScreen ? 'primary' : ink),
            minimumScaleFactor(0.7),
          ]}
        >
          {props.signedOutText}
        </Text>
      </VStack>
    );
  }

  if (family === 'accessoryInline') {
    return <Text modifiers={[...root, ...spoken]}>{`${props.value} ${props.valueLabel}`}</Text>;
  }

  if (family === 'accessoryCircular') {
    if (props.progress === undefined) {
      return (
        <VStack modifiers={[...root, ...spoken]}>
          <Text
            modifiers={[
              font({ size: 15, weight: 'bold', design: 'rounded' }),
              minimumScaleFactor(0.5),
              privacySensitive(),
            ]}
          >
            {props.value}
          </Text>
          <Text modifiers={[font({ size: 10 }), lineLimit(1)]}>{props.unit}</Text>
        </VStack>
      );
    }
    return (
      <Gauge
        value={props.progress}
        modifiers={[...root, gaugeStyle('circularCapacity'), ...spoken]}
        currentValueLabel={
          <Text
            modifiers={[
              font({ weight: 'bold', design: 'rounded' }),
              minimumScaleFactor(0.5),
              privacySensitive(),
            ]}
          >
            {props.value}
          </Text>
        }
      />
    );
  }

  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={2} modifiers={[...root, ...spoken]}>
        <Text
          modifiers={[
            font({ textStyle: 'headline', design: 'rounded' }),
            monospacedDigit(),
            lineLimit(1),
            minimumScaleFactor(0.7),
            privacySensitive(),
          ]}
        >
          {`${props.value} ${props.valueLabel}`}
        </Text>
        {props.progress !== undefined ? (
          <Gauge
            value={props.progress}
            modifiers={[gaugeStyle('linearCapacity'), privacySensitive()]}
          />
        ) : null}
        <Text modifiers={[font({ textStyle: 'caption' }), lineLimit(1), privacySensitive()]}>
          {props.protein}
        </Text>
      </VStack>
    );
  }

  // Home Screen: the plate. The ring shows progress only; the number is on the line below it,
  // so it is not shown twice.
  const summary = (
    <VStack alignment="leading" spacing={4} modifiers={spoken}>
      {props.progress !== undefined ? (
        <Gauge
          value={props.progress}
          modifiers={[gaugeStyle('circularCapacity'), tint(ring), privacySensitive()]}
        />
      ) : (
        <Text
          modifiers={[
            font({ size: 32, weight: 'bold', design: 'rounded' }),
            foregroundStyle(ink),
            monospacedDigit(),
            minimumScaleFactor(0.6),
            lineLimit(1),
            privacySensitive(),
          ]}
        >
          {props.value}
        </Text>
      )}
      <Spacer />
      <Text
        modifiers={[
          font({ textStyle: 'subheadline', weight: 'semibold' }),
          foregroundStyle(ink),
          lineLimit(1),
          minimumScaleFactor(0.7),
          privacySensitive(),
        ]}
      >
        {props.progress !== undefined ? `${props.value} ${props.valueLabel}` : props.valueLabel}
      </Text>
      <Text
        modifiers={[
          font({ textStyle: 'caption' }),
          foregroundStyle(muted),
          lineLimit(1),
          minimumScaleFactor(0.7),
          privacySensitive(),
        ]}
      >
        {props.protein}
      </Text>
    </VStack>
  );

  if (family === 'systemMedium') {
    return (
      <HStack spacing={12} modifiers={root}>
        {summary}
        <Spacer />
        <Link destination={props.logUrl}>
          <Text
            modifiers={[
              font({ textStyle: 'headline' }),
              foregroundStyle(plate),
              padding({ horizontal: 16, vertical: 10 }),
              frame({ minWidth: 110 }),
              // A light capsule on the spruce plate, like the app's "Log mad" button.
              background(ink, shapes.capsule()),
            ]}
          >
            {props.logLabel}
          </Text>
        </Link>
      </HStack>
    );
  }

  return (
    <VStack alignment="leading" modifiers={root}>
      {summary}
    </VStack>
  );
};

/** Shown before the app has written anything (= signedOutWidgetProps() in widget-data.ts). */
export const INITIAL_WIDGET_PROPS: WidgetProps = {
  signedIn: false,
  value: '',
  valueLabel: '',
  protein: '',
  unit: da.units.kcal,
  logLabel: da.tabs.log,
  signedOutText: da.widget.signedOut,
  summary: da.widget.signedOut,
  logUrl: 'mundfuld://log?mode=voice',
  openUrl: 'mundfuld://',
};

/**
 * Contains a native failure inside this module. A try/catch around `require()` is not enough:
 * in release builds Metro catches what a module throws while loading and reports it as fatal.
 */
function register() {
  try {
    return createWidget('MundfuldToday', TodayWidget, INITIAL_WIDGET_PROPS);
  } catch {
    return null;
  }
}

export default register();
