// jest-expo runs the tests with the same Babel preset as Metro (docs/decisions/M11.md, decision 9).
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/src'],
  // Screen tests load expo-router and React Native on first use; 5 s is too tight on a busy PC.
  testTimeout: 30000,
  resolver: '<rootDir>/jest/resolver.js',
  setupFiles: ['<rootDir>/jest/native-mocks.js'],
  // jest-expo's list plus Garmin's FIT SDK (ES modules only), which Babel must compile too.
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|@garmin/fitsdk))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
  moduleNameMapper: {
    // The SDK's package.json "types" would win otherwise; use its JS entry (like Metro).
    '^@garmin/fitsdk$': '<rootDir>/node_modules/@garmin/fitsdk/src/index.js',
    '^fflate$': '<rootDir>/node_modules/fflate/lib/index.cjs',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@mundfuld/shared$': '<rootDir>/../../packages/shared/src/index.ts',
    '^@mundfuld/shared/fit$': '<rootDir>/../../packages/shared/src/fit.ts',
    // Always use the app's own zod, like Metro does (metro.config.js).
    '^zod/mini$': require.resolve('zod/mini', { paths: [__dirname] }),
  },
};
