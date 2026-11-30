import { signedOutWidgetProps, widgetProps } from '../lib/widget-data';

const totals = { kcal: 500, protein: 20 };

// expo-widgets writes these props to UserDefaults; a null becomes NSNull and throws there.
test('no widget props ever contain null (UserDefaults throws on NSNull)', () => {
  const { INITIAL_WIDGET_PROPS } = require('./today-widget');
  for (const props of [
    INITIAL_WIDGET_PROPS,
    signedOutWidgetProps(),
    widgetProps(totals, { kcal: null, protein: null } as never),
    widgetProps(totals, { kcal: 2000, protein: 90 } as never),
  ]) {
    expect(Object.values(props)).not.toContain(null);
  }
});

test('loading the widget module never throws, also when the native widget does', () => {
  jest.isolateModules(() => {
    const { createWidget } = require('expo-widgets') as { createWidget: jest.Mock };
    createWidget.mockImplementationOnce(() => {
      throw new Error('native failure');
    });
    expect((require('./today-widget') as { default: unknown }).default).toBeNull();
  });
});
