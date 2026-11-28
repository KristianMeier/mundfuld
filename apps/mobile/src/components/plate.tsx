import { type DiaryDay, kcalBudget } from '@mundfuld/shared';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { da } from '@/i18n/da';
import { formatDa } from '@/lib/format';
import { fraction, macroBars, ringArc } from '@/lib/progress';
import { PLATE_MACROS, RADIUS, SPACE } from '@/theme/tokens';
import { ROUNDED } from '@/theme/type';
import { useTheme } from '@/theme/use-theme';
import { IconButton, T } from './ui';

const RING = 136;
const STROKE = 12;

/**
 * The day summary (DESIGN.md "Plate"): a spruce card with the calorie ring (eaten / target,
 * "kcal tilbage" in the centre), eaten and target beside it, then protein, carbs and fat with
 * a coloured dot, the value and a thin bar. Without a target: no ring, just the eaten kcal.
 * Over the target the ring simply closes – never red (SPEC 13).
 */
export function Plate({
  day,
  onEditGoals,
  burned = 0,
}: {
  day: DiaryDay;
  onEditGoals: () => void;
  /** kcal from the day's activities (beta "garmin"); added to the target, never invented. */
  burned?: number;
}) {
  const { colors } = useTheme();
  const goal = day.targets.kcal;
  const target = kcalBudget(goal, burned);
  const eaten = day.totals.kcal;
  const over = target !== null && eaten > target;
  const bars = macroBars(day.totals, day.targets.protein);
  const proteinTarget = day.targets.protein;

  return (
    <View style={[styles.plate, { backgroundColor: colors.plate }]} testID="plate">
      <View style={styles.top}>
        {target !== null ? (
          <>
            <Ring progress={fraction(eaten, target)}>
              <T variant="title" tone="plateInk" style={styles.ringNumber} testID="kcal-total">
                {formatDa(Math.abs(target - eaten), 0)}
              </T>
              <T variant="caption" tone="plateMuted" style={styles.center}>
                {over ? da.diary.overShort : da.diary.left}
              </T>
            </Ring>
            <View style={styles.side}>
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
    </View>
  );
}

function Ring({ progress, children }: { progress: number; children: React.ReactNode }) {
  const { colors } = useTheme();
  const r = (RING - STROKE) / 2;
  const { dash, gap } = ringArc(r, progress);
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
          <Circle
            cx={RING / 2}
            cy={RING / 2}
            r={r}
            stroke={colors.plateRing}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${gap}`}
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
  top: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xl },
  side: { flex: 1, gap: SPACE.m },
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
