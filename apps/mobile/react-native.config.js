// Native modules that npm installs as (peer) dependencies of expo-router's drawer, but the app
// does not use. Keeping them out of iOS autolinking removes their start-up code. They were
// suspected in the launch crash of TestFlight build 7, but build 8 without them crashes the same
// way (see docs/decisions/crash-build-7.md).
module.exports = {
  dependencies: {
    'react-native-gesture-handler': { platforms: { ios: null } },
    'react-native-reanimated': { platforms: { ios: null } },
  },
};
