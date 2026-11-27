// jest-expo runs the tests with the same Babel preset as Metro (docs/decisions/M11.md, decision 9).
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/src'],
  // Screen tests load expo-router and React Native on first use; 5 s is too tight on a busy PC.
  testTimeout: 30000,
  resolver: '<rootDir>/jest/resolver.js',
  // Screen tests render the whole router; the first one in a file can take > 5 s on a busy PC.
  testTimeout: 30_000,
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@mundfuld/shared$': '<rootDir>/../../packages/shared/src/index.ts',
    // Always use the app's own zod, like Metro does (metro.config.js).
    '^zod/mini$': require.resolve('zod/mini', { paths: [__dirname] }),
  },
};
