// Wraps the React Native Jest resolver with the same rules as metro.config.js, inside
// packages/shared only: NodeNext-style './x.js' imports resolve to './x.ts', and bare imports
// (zod/mini, Babel's runtime helpers) resolve from apps/mobile/node_modules – so the tests also
// work in a checkout where only the app's dependencies are installed (no root node_modules).
const path = require('path');
const baseResolver = require('@react-native/jest-preset/jest/resolver.js');

const appRoot = path.resolve(__dirname, '..');
const sharedSrc = path.resolve(__dirname, '../../../packages/shared/src');

module.exports = (request, options) => {
  const fromShared = !path.relative(sharedSrc, options.basedir).startsWith('..');
  if (fromShared && request.startsWith('.') && request.endsWith('.js')) {
    return baseResolver(request.slice(0, -3), options);
  }
  if (fromShared && !request.startsWith('.') && !path.isAbsolute(request)) {
    return baseResolver(request, { ...options, basedir: appRoot });
  }
  return baseResolver(request, options);
};
