// jest-expo runs the tests with the same Babel preset as Metro (docs/decisions/M11.md, decision 9).
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/src'],
  resolver: '<rootDir>/jest/resolver.js',
  setupFiles: ['<rootDir>/jest/native-mocks.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@mundfuld/shared$': '<rootDir>/../../packages/shared/src/index.ts',
    // Always use the app's own zod, like Metro does (metro.config.js).
    '^zod/mini$': require.resolve('zod/mini', { paths: [__dirname] }),
  },
};
