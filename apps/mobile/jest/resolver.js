// Wraps the React Native Jest resolver with the same rules as metro.config.js for
// packages/shared: NodeNext-style './x.js' imports resolve to './x.ts', and bare imports
// (zod/mini, and the @babel/runtime helpers Babel adds) resolve from the app's own
// node_modules, so the tests do not depend on an install in the repo root.
const path = require('path');
const baseResolver = require('@react-native/jest-preset/jest/resolver.js');

const appDir = path.resolve(__dirname, '..');
const sharedSrc = path.resolve(__dirname, '../../../packages/shared/src');

module.exports = (request, options) => {
  const fromShared = !path.relative(sharedSrc, options.basedir).startsWith('..');
  if (fromShared && request.startsWith('.') && request.endsWith('.js')) {
    return baseResolver(request.slice(0, -3), options);
  }
  if (fromShared && !request.startsWith('.') && !path.isAbsolute(request)) {
    return baseResolver(request, { ...options, basedir: appDir });
  }
  return baseResolver(request, options);
};
