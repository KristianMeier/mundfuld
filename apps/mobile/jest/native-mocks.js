// Inert fakes for the native modules behind AI logging (M11 step 3). jest-expo has no mocks
// for expo-audio's recorder or the new expo-file-system/expo-image-manipulator classes, and any
// test that imports src/app/log.tsx loads them. Tests that exercise recording or photos
// override these with their own jest.mock() factories (src/__tests__/log-media.test.tsx).
jest.mock('expo-audio', () => ({
  useAudioRecorder: () => ({
    uri: null,
    prepareToRecordAsync: async () => undefined,
    record: () => undefined,
    stop: async () => undefined,
  }),
  requestRecordingPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
  setAudioModeAsync: async () => undefined,
  AudioQuality: { MIN: 0, LOW: 32, MEDIUM: 64, HIGH: 96, MAX: 127 },
  IOSOutputFormat: { MPEG4AAC: 'aac ' },
}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
  launchCameraAsync: async () => ({ canceled: true, assets: null }),
  launchImageLibraryAsync: async () => ({ canceled: true, assets: null }),
}));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: () => {
      throw new Error('expo-image-manipulator is not available in tests');
    },
  },
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
}));
jest.mock('expo-file-system', () => ({
  File: class {
    constructor(path) {
      this.path = path;
    }
    get size() {
      return 0;
    }
    get exists() {
      return false;
    }
    delete() {}
  },
  Directory: class {
    get exists() {
      return false;
    }
    create() {}
    delete() {}
  },
  Paths: { document: 'file:///documents', cache: 'file:///cache' },
}));
// Beta "offline": always online unless a test installs its own queue (setOfflineQueue).
jest.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isConnected: true, isInternetReachable: true }),
  addNetworkStateListener: () => ({ remove: () => undefined }),
}));
// Sign in with Apple (login/sign-up screens): the native button becomes a plain Pressable so
// tests can find and press it; signInAsync is never reached (tests inject a fake NativeSocial).
jest.mock('expo-apple-authentication', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    isAvailableAsync: async () => true,
    signInAsync: async () => {
      throw new Error('expo-apple-authentication is not available in tests');
    },
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    AppleAuthenticationButtonType: { SIGN_IN: 0, CONTINUE: 1, SIGN_UP: 2 },
    AppleAuthenticationButtonStyle: { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 },
    AppleAuthenticationButton: ({ onPress, testID }) =>
      React.createElement(
        Pressable,
        { onPress, testID, accessibilityRole: 'button', accessibilityLabel: 'Fortsæt med Apple' },
        React.createElement(Text, null, 'Fortsæt med Apple'),
      ),
  };
});

// The .FIT file picker (beta "garmin"); src/__tests__/garmin.test.tsx overrides it.
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: async () => ({ canceled: true, assets: null }),
}));

// --- DESIGN-APP.md native UI ------------------------------------------------------------------
// SF Symbols: an empty view (icons are decorative).
jest.mock('expo-symbols', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { SymbolView: (props) => React.createElement(View, { testID: props.testID }) };
});
jest.mock('expo-haptics', () => ({
  selectionAsync: async () => undefined,
  impactAsync: async () => undefined,
  notificationAsync: async () => undefined,
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
// The native segmented control: one pressable segment per value, with the role the control
// was given (tablist → tab, radiogroup → radio), so tests press segments by name.
jest.mock('@react-native-segmented-control/segmented-control', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');
  function SegmentedControl(props) {
    const role = props.accessibilityRole === 'tablist' ? 'tab' : 'radio';
    return React.createElement(
      View,
      { accessibilityRole: props.accessibilityRole, accessibilityLabel: props.accessibilityLabel },
      (props.values ?? []).map((value, i) =>
        React.createElement(
          Pressable,
          {
            key: value,
            accessibilityRole: role,
            accessibilityLabel: value,
            accessibilityState: {
              selected: i === props.selectedIndex,
              checked: i === props.selectedIndex,
              disabled: props.enabled === false,
            },
            disabled: props.enabled === false,
            onPress: () => props.onChange?.({ nativeEvent: { selectedSegmentIndex: i, value } }),
          },
          React.createElement(Text, null, value),
        ),
      ),
    );
  }
  return { __esModule: true, default: SegmentedControl };
});
jest.mock('@react-native-community/datetimepicker', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: () => React.createElement(View, { testID: 'date-picker' }),
  };
});
// Swipe actions: render the row only (the same actions are in the edit sheet and menus).
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ children }) => React.createElement(React.Fragment, null, children),
  };
});
jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');
  const gesture = () => ({});
  return {
    GestureHandlerRootView: ({ children, style }) => React.createElement(View, { style }, children),
    GestureDetector: ({ children }) => React.createElement(React.Fragment, null, children),
    Directions: { RIGHT: 1, LEFT: 2, UP: 4, DOWN: 8 },
    useFlingGesture: gesture,
    useCompetingGestures: gesture,
    useSimultaneousGestures: gesture,
  };
});

// Expo Router's native header composition (Stack.Title/Toolbar/SearchBar) only works inside a
// native stack; screen tests render pages under a Slot. These stand-ins render the header in
// the page instead: the title as a header text, toolbar buttons as buttons with their label,
// the search bar as a text field (testID "search-input"). Link context menus render the
// trigger only.
jest.mock('expo-router', () => {
  const React = require('react');
  const { Pressable, Text, TextInput, View } = require('react-native');
  const actual = jest.requireActual('expo-router');
  const Title = ({ children }) =>
    React.createElement(Text, { accessibilityRole: 'header', testID: 'screen-title' }, children);
  const Toolbar = ({ children }) => React.createElement(View, null, children);
  Toolbar.Button = ({ accessibilityLabel, onPress, disabled, children, hidden }) =>
    hidden
      ? null
      : React.createElement(
          Pressable,
          {
            accessibilityRole: 'button',
            accessibilityLabel,
            accessibilityState: { disabled: !!disabled },
            disabled,
            onPress,
          },
          children,
        );
  Toolbar.Label = ({ children }) => React.createElement(Text, null, children);
  Toolbar.Menu = ({ children }) => React.createElement(View, null, children);
  Toolbar.MenuAction = ({ children, onPress }) =>
    React.createElement(Pressable, { accessibilityRole: 'button', onPress }, children);
  Toolbar.Spacer = () => null;
  Toolbar.View = ({ children }) => React.createElement(View, null, children);
  Toolbar.Icon = () => null;
  Toolbar.Badge = () => null;
  Toolbar.SearchBarSlot = () => null;
  const SearchBar = ({ placeholder, onChangeText }) =>
    React.createElement(TextInput, {
      testID: 'search-input',
      accessibilityLabel: placeholder,
      placeholder,
      onChangeText: (text) => onChangeText?.({ nativeEvent: { text } }),
    });
  const RealStack = actual.Stack;
  const Stack = (props) => React.createElement(RealStack, props);
  Object.assign(Stack, RealStack, { Title, Toolbar, SearchBar });
  const RealLink = actual.Link;
  const Link = ({ children, href, asChild }) => {
    const items = React.Children.toArray(children);
    const trigger = items.find((c) => c.type === Link.Trigger);
    if (!trigger) return React.createElement(RealLink, { href, asChild }, children);
    return React.createElement(React.Fragment, null, trigger.props.children);
  };
  Object.assign(Link, RealLink, {
    Trigger: ({ children }) => React.createElement(React.Fragment, null, children),
    Menu: () => null,
    MenuAction: () => null,
    Preview: () => null,
  });
  return { ...actual, Stack, Link };
});

// App icon quick actions: registering does nothing; src/__tests__/quick-actions.test.ts checks
// the items and their hrefs.
jest.mock('expo-quick-actions', () => ({
  setItems: jest.fn(async () => undefined),
  isSupported: async () => true,
  addListener: () => ({ remove: () => undefined }),
  initial: undefined,
  maxCount: 4,
}));
jest.mock('expo-quick-actions/router', () => ({
  useQuickActionRouting: jest.fn(),
  isRouterAction: () => true,
}));

// Home Screen widget (expo-widgets + @expo/ui): createWidget returns a fake whose timeline
// writes are jest.fn()s; the SwiftUI components/modifiers are never rendered in tests (the
// widget function is a string after babel-preset-expo's 'widget' transform).
jest.mock('expo-widgets', () => ({
  createWidget: jest.fn(() => ({
    updateTimeline: jest.fn(),
    updateSnapshot: jest.fn(),
    reload: jest.fn(),
    getTimeline: jest.fn(async () => []),
  })),
  widgetsDirectory: null,
  addUserInteractionListener: () => ({ remove: () => undefined }),
}));
// (jest.mock factories may not reference outer variables, hence the repetition.)
jest.mock(
  '@expo/ui/swift-ui',
  () => new Proxy({ __esModule: true }, { get: (t, k) => (k in t ? t[k] : () => null) }),
);
jest.mock(
  '@expo/ui/swift-ui/modifiers',
  () => new Proxy({ __esModule: true }, { get: (t, k) => (k in t ? t[k] : () => null) }),
);

// Native menu pickers (meal, unit – src/components/menu-picker.tsx): one radio per option, so
// tests choose by name and check `toBeSelected()` like with chips.
jest.mock('@/components/menu-picker', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');
  return {
    MenuPicker: ({ options, value, onChange, label, disabled, testID }) =>
      React.createElement(
        View,
        { accessibilityRole: 'radiogroup', accessibilityLabel: label, testID },
        options.map((o) =>
          React.createElement(
            Pressable,
            {
              key: o.value,
              accessibilityRole: 'radio',
              accessibilityLabel: o.a11y ?? o.label,
              accessibilityState: {
                selected: o.value === value,
                checked: o.value === value,
                disabled: !!disabled,
              },
              disabled,
              onPress: () => onChange(o.value),
            },
            React.createElement(Text, null, o.label),
          ),
        ),
      ),
  };
});

// A meal's "…" menu (src/components/meal-menu.tsx) is a SwiftUI Menu, which does not render in
// Jest: here it is a plain button that opens the same items as an action sheet, so tests press
// "…" by its label and answer the sheet (ActionSheetIOS spies).
jest.mock('@/components/meal-menu', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  const { showActions } = require('@/lib/action-menu');
  return {
    MealMenu: ({ title, label, items }) =>
      items.length
        ? React.createElement(
            Pressable,
            {
              accessibilityRole: 'button',
              accessibilityLabel: label,
              onPress: () => showActions(title, items),
            },
            React.createElement(Text, null, '…'),
          )
        : null,
  };
});

// Build-time feature config (src/config/features.json): tests exercise every optional feature,
// so they all get a switch here. The shipped values are checked in src/lib/build-features.test.ts.
jest.mock('../src/config/features.json', () => ({
  sources: 'optional',
  refine: 'optional',
  multiMeal: 'optional',
  whatsMissing: 'optional',
  recipes: 'optional',
  dietGuidelines: 'optional',
  household: 'optional',
  garmin: 'optional',
  offline: 'optional',
  canteen: 'optional',
}));
