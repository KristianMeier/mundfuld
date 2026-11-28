// jest-expo runs the tests with the same Babel preset as Metro (docs/decisions/M11.md, decision 9).
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/src'],
  // Screen tests load expo-router and React Native on first use; 5 s is too tight on a busy PC.
  testTimeout: 30000,
  resolver: '<rootDir>/jest/resolver.js',
  setupFiles: ['<rootDir>/jest/native-mocks.js'],
  moduleNameMapper: {
    // fflate's package.json "types" would win otherwise; use its CommonJS entry.
    '^fflate$': '<rootDir>/node_modules/fflate/lib/index.cjs',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@mundfuld/shared$': '<rootDir>/../../packages/shared/src/index.ts',
    '^@mundfuld/shared/fit$': '<rootDir>/../../packages/shared/src/fit.ts',
    // Test-only FIT file writer (no Garmin SDK in the app, not even for tests).
    '^@mundfuld/shared/testing/fit$': '<rootDir>/../../packages/shared/test/fit-writer.ts',
    // Always use the app's own zod, like Metro does (metro.config.js).
    '^zod/mini$': require.resolve('zod/mini', { paths: [__dirname] }),
  },
};
