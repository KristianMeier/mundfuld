import appJson from '../../app.json';
import { da } from '@/i18n/da';
import { dayWith } from '@/test-utils/fake-api';
import TodayWidget, { INITIAL_WIDGET_PROPS } from '@/widgets/today-widget';
import { signedOutWidgetProps, WIDGET_LOG_URL, widgetProps, widgetTimeline } from './widget-data';

const targets = { kcal: 2000, protein: 90 };

describe('widgetProps', () => {
  it('shows kcal left, the ring fill and protein of the target', () => {
    const p = widgetProps({ kcal: 1234.4, protein: 45.6 }, targets);
    expect(p).toMatchObject({
      signedIn: true,
      value: '766',
      valueLabel: 'kcal tilbage',
      protein: '46 / 90 g protein',
      logLabel: 'Log mad',
      logUrl: 'mundfuld://log?mode=voice',
      openUrl: 'mundfuld://',
    });
    expect(p.progress).toBeCloseTo(0.6172, 3);
    expect(p.summary).toBe('766 kcal tilbage, 46 / 90 g protein');
  });

  it('says "kcal over målet" above the target and closes the ring (never red)', () => {
    const p = widgetProps({ kcal: 2250, protein: 100 }, targets);
    expect(p.value).toBe('250');
    expect(p.valueLabel).toBe(da.diary.overShort);
    expect(p.progress).toBe(1);
  });

  it('shows kcal eaten and no ring without a kcal target', () => {
    const p = widgetProps({ kcal: 1500, protein: 60 }, { kcal: null, protein: null });
    expect(p).toMatchObject({
      value: '1.500',
      valueLabel: 'kcal spist',
      progress: null,
      protein: '60 g protein',
    });
  });

  it('only carries numbers and fixed texts – no food names', () => {
    const keys = Object.keys(widgetProps({ kcal: 1, protein: 1 }, targets)).sort();
    expect(keys).toEqual(
      [
        'logLabel',
        'logUrl',
        'openUrl',
        'progress',
        'protein',
        'signedIn',
        'signedOutText',
        'summary',
        'unit',
        'value',
        'valueLabel',
      ].sort(),
    );
  });
});

describe('widgetTimeline', () => {
  const now = new Date(2026, 10, 28, 18, 30);

  it("writes today's numbers now and a zeroed day at the next local midnight", () => {
    const day = dayWith('2026-11-28');
    day.totals = { kcal: 800, protein: 30, carbs: 0, fat: 0 };
    const entries = widgetTimeline(day, now);
    expect(entries).toHaveLength(2);
    expect(entries?.[0]?.date).toBe(now);
    expect(entries?.[0]?.props.value).toBe('1.200');
    expect(entries?.[1]?.date).toEqual(new Date(2026, 10, 29, 0, 0, 0, 0));
    expect(entries?.[1]?.props).toMatchObject({ value: '2.000', progress: 0 });
  });

  it('is null for any other day than today', () => {
    expect(widgetTimeline(dayWith('2026-11-27'), now)).toBeNull();
  });
});

describe('the widget', () => {
  it('starts signed out (before the app has written anything)', () => {
    expect(INITIAL_WIDGET_PROPS).toEqual(signedOutWidgetProps());
    expect(TodayWidget.updateTimeline).toBeDefined();
  });

  it('is configured in app.json with the Danish texts and the App Group', () => {
    const plugin = appJson.expo.plugins.find(
      (p) => Array.isArray(p) && p[0] === 'expo-widgets',
    ) as [string, { bundleIdentifier: string; groupIdentifier: string; widgets: unknown[] }];
    expect(plugin).toBeDefined();
    const [, options] = plugin;
    expect(options.bundleIdentifier).toBe('app.mundfuld.widget');
    expect(options.groupIdentifier).toBe('group.app.mundfuld');
    expect(options.widgets).toEqual([
      expect.objectContaining({
        name: 'MundfuldToday',
        displayName: da.widget.displayName,
        description: da.widget.description,
        ios: expect.objectContaining({
          supportedFamilies: expect.arrayContaining([
            'systemSmall',
            'systemMedium',
            'accessoryCircular',
            'accessoryRectangular',
          ]),
          initialLayout: './src/widgets/today-widget.tsx',
        }),
      }),
    ]);
  });

  it('deep-links "Log mad" to the voice tab of /log', () => {
    expect(WIDGET_LOG_URL).toBe('mundfuld://log?mode=voice');
  });
});
