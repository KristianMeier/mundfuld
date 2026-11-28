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
// The .FIT file picker (beta "garmin"); src/__tests__/garmin.test.tsx overrides it.
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: async () => ({ canceled: true, assets: null }),
}));
