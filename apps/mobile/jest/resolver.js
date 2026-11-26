// Wraps the React Native Jest resolver so packages/shared's NodeNext-style './x.js' imports
// resolve to './x.ts' – the same rule as metro.config.js. Only applies inside packages/shared.
const path = require('path');
const baseResolver = require('@react-native/jest-preset/jest/resolver.js');

const sharedSrc = path.resolve(__dirname, '../../../packages/shared/src');

module.exports = (request, options) => {
  const fromShared = !path.relative(sharedSrc, options.basedir).startsWith('..');
  if (fromShared && request.startsWith('.') && request.endsWith('.js')) {
    return baseResolver(request.slice(0, -3), options);
  }
  return baseResolver(request, options);
};
