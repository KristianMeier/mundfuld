import { type DiaryDay, kcalBudget } from '@mundfuld/shared';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { da } from '@/i18n/da';
import { formatDa } from '@/lib/format';
import { plateSummary } from '@/lib/plate-summary';
import { fraction, macroBars, ringArc } from '@/lib/progress';
import { PLATE_MACROS, RADIUS, SPACE } from '@/theme/tokens';
import { ROUNDED } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';
import { IconButton, T } from './ui';

const RING = 136;
const STROKE = 12;
/** Ring numbers stop growing here; the rest of the plate scales with Dynamic Type. */
const RING_MAX_SCALE = 1.4;
/** From this text size (accessibility sizes) the ring sits above the numbers. */
const STACK_FROM_SCALE = 1.6;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** The ring fills from 0 once per app run (DESIGN-APP.md "Motion"); later plates draw at once. */
let ringAnimated = false;
/** Tests reset it. */
export function resetRingAnimation(): void {
  ringAnimated = false;
}

/**
 * The day summary (DESIGN.md "Plate"): a spruce card with the calorie ring (eaten / target,
 * "kcal tilbage" in the centre), eaten and target beside it, then protein, carbs and fat with
 * a coloured dot, the value and a thin bar. Without a target: no ring, just the eaten kcal.
 * Over the target the ring simply closes – never red (SPEC 13).
 */
export function Plate({
  day,
  onEditGoals,
  onPress,
  burned = 0,
}: {
  day: DiaryDay;
  onEditGoals: () => void;
  /** Tap on the plate: the detail sheet (macros vs goals). */
  onPress?: () => void;
  /** kcal from the day's activities (beta "garmin"); added to the target, never invented. */
  burned?: number;
}) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= STACK_FROM_SCALE;
  const goal = day.targets.kcal;
  const target = kcalBudget(goal, burned);
  const eaten = day.totals.kcal;
  const over = target !== null && eaten > target;
  const bars = macroBars(day.totals, day.targets.protein);
  const proteinTarget = day.targets.protein;

  return (
    <Pressable
      testID="plate"
      // VoiceOver: one element with one sentence; the goals button is a custom action.
      accessible
      accessibilityRole={onPress ? 'button' : 'summary'}
      accessibilityLabel={plateSummary(day, burned)}
      accessibilityHint={onPress ? da.diaryExtra.plate.hint : undefined}
      accessibilityActions={[{ name: 'editGoals', label: da.diaryNav.goalsLabel }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'editGoals') onEditGoals();
      }}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.plate,
        { backgroundColor: colors.plate },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.top, stacked && styles.topStacked]}>
        {target !== null ? (
          <>
            <Ring progress={fraction(eaten, target)}>
              <T
                variant="title"
                tone="plateInk"
                style={styles.ringNumber}
                testID="kcal-total"
                maxFontSizeMultiplier={RING_MAX_SCALE}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {formatDa(Math.abs(target - eaten), 0)}
              </T>
              <T
                variant="caption"
                tone="plateMuted"
                style={styles.center}
                maxFontSizeMultiplier={RING_MAX_SCALE}
                numberOfLines={2}
              >
                {over ? da.diary.overShort : da.diary.left}
              </T>
            </Ring>
            <View style={[styles.side, stacked && styles.sideStacked]}>
              <Stat label={da.diary.eatenLabel} value={`${formatDa(eaten, 0)} ${da.units.kcal}`} />
              <Stat
                label={da.diary.targetLabel}
                value={
                  burned > 0 && goal !== null
                    ? da.activity.goalPlusBurned(formatDa(goal, 0), formatDa(burned, 0))
                    : `${formatDa(target, 0)} ${da.units.kcal}`
                }
                testID="goal-kcal"
              />
            </View>
          </>
        ) : (
          <View style={styles.side}>
            <T variant="display" tone="plateInk" testID="kcal-total">
              {formatDa(eaten, 0)}
            </T>
            <T variant="small" tone="plateMuted">
              {da.diary.eaten}
            </T>
            {burned > 0 ? (
              <T variant="small" tone="plateMuted" testID="burned">
                {`${formatDa(burned, 0)} ${da.units.kcal} ${da.activity.burned}`}
              </T>
            ) : null}
          </View>
        )}
        <View style={styles.edit}>
          <IconButton
            icon="pencil"
            label={da.diaryNav.goalsLabel}
            onPress={onEditGoals}
            size={40}
            tone="plate"
          />
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: colors.plateTrack }]} />

      <View style={styles.macros}>
        <MacroRow
          label={da.diary.protein}
          color={PLATE_MACROS.protein}
          value={`${formatDa(day.totals.protein)}${proteinTarget !== null ? ` / ${formatDa(proteinTarget, 0)}` : ''} ${da.units.g}`}
          fill={bars.protein}
        />
        <MacroRow
          label={da.diary.carbs}
          color={PLATE_MACROS.carbs}
          value={`${formatDa(day.totals.carbs)} ${da.units.g}`}
          fill={bars.carbs}
        />
        <MacroRow
          label={da.diary.fat}
          color={PLATE_MACROS.fat}
          value={`${formatDa(day.totals.fat)} ${da.units.g}`}
          fill={bars.fat}
        />
      </View>
    </Pressable>
  );
}

function Ring({ progress, children }: { progress: number; children: React.ReactNode }) {
  const { colors } = useTheme();
  const r = (RING - STROKE) / 2;
  const { circumference, dash, gap } = ringArc(r, progress);
  // One fill animation per app run (0 → the day's progress), skipped with Reduce Motion.
  const [animating, setAnimating] = useState(() => !ringAnimated && progress > 0);
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!animating) return;
    ringAnimated = true;
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!alive) return;
        if (reduce) return setAnimating(false);
        Animated.timing(grow, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start(() => {
          if (alive) setAnimating(false);
        });
      });
    return () => {
      alive = false;
      grow.stopAnimation();
    };
    // Only the first render decides; later progress changes draw at once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // While animating: one dash as long as the circle, pushed back by the part not yet drawn.
  const stroke = animating
    ? {
        strokeDasharray: `${circumference} ${circumference}`,
        strokeDashoffset: grow.interpolate({
          inputRange: [0, 1],
          outputRange: [circumference, circumference - dash],
        }),
      }
    : { strokeDasharray: `${dash} ${gap}`, strokeDashoffset: 0 };
  return (
    <View style={styles.ring}>
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          stroke={colors.plateTrack}
          strokeWidth={STROKE}
          fill="none"
        />
        {progress > 0 ? (
          <AnimatedCircle
            cx={RING / 2}
            cy={RING / 2}
            r={r}
            stroke={colors.plateRing}
            strokeWidth={STROKE}
            strokeLinecap="round"
            {...stroke}
            fill="none"
            // Start at 12 o'clock.
            transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
          />
        ) : null}
      </Svg>
      <View style={styles.ringCenter}>{children}</View>
    </View>
  );
}

function Stat({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View>
      <T variant="caption" tone="plateMuted">
        {label}
      </T>
      <T variant="heading" tone="plateInk" style={styles.tabular} testID={testID}>
        {value}
      </T>
    </View>
  );
}

function MacroRow({
  label,
  value,
  color,
  fill,
}: {
  label: string;
  value: string;
  color: string;
  fill: number;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.macro}>
      <View style={styles.macroHead}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <T variant="small" tone="plateInk" style={styles.flex}>
          {label}
        </T>
        <T variant="smallStrong" tone="plateInk" style={styles.tabular}>
          {value}
        </T>
      </View>
      <View
        style={[styles.track, { backgroundColor: colors.plateTrack }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View
          style={[
            styles.fill,
            { backgroundColor: color, width: `${Math.round(fill * 1000) / 10}%` },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  tabular: { ...ROUNDED, fontVariant: ['tabular-nums'] },
  plate: { borderRadius: RADIUS.plate, padding: SPACE.xl, gap: SPACE.l },
  pressed: { opacity: 0.85 },
  top: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xl },
  topStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  side: { flex: 1, gap: SPACE.m },
  sideStacked: { flex: 0, alignSelf: 'stretch' },
  edit: { position: 'absolute', top: -8, right: -8 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { alignItems: 'center', paddingHorizontal: STROKE + 6 },
  ringNumber: { ...ROUNDED, fontVariant: ['tabular-nums'], textAlign: 'center' },
  divider: { height: StyleSheet.hairlineWidth },
  macros: { gap: SPACE.m },
  macro: { gap: 6 },
  macroHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s },
  dot: { width: 10, height: 10, borderRadius: 5 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
});
