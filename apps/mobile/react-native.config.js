// Native modules that npm installs as (peer) dependencies of expo-router's drawer, but the app
// does not use. Keeping them out of iOS autolinking removes their start-up code: TestFlight
// build 7 crashed at launch while react-native-gesture-handler installed its UI-runtime bindings
// through react-native-worklets (see docs/decisions/crash-build-7.md).
module.exports = {
  dependencies: {
    'react-native-gesture-handler': { platforms: { ios: null } },
    'react-native-reanimated': { platforms: { ios: null } },
  },
};
