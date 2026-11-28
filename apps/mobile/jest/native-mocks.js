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
