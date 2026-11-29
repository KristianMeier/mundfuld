# Crash at launch – TestFlight build 7 (29 Nov 2026)

Crash log (iPhone17,5, iOS 27.2.1): `EXC_CRASH (SIGABRT)` right after launch. An Objective-C
exception was thrown inside a void TurboModule method (`ObjCTurboModule::performVoidMethodInvocation`)
while, on the JS thread, `RNGestureHandlerModule installUIRuntimeBindings` was waiting on
`worklets::AroundLock` (react-native-gesture-handler 3.3 + react-native-worklets 0.13), and the main
thread was compiling the worklets UI runtime in Hermes.

| Decision | Why |
|---|---|
| Removed react-native-gesture-handler, react-native-reanimated and react-native-worklets from the app's dependencies | They were only used for row swipes, the day/week fling and the root wrapper – all replaceable |
| Day/week swipe uses React Native's `PanResponder` (`src/lib/use-fling.ts`) | No native module, no UI runtime |
| Row swipes removed; delete/move stay in the long-press context menu and VoiceOver actions; saved meals delete on long-press | Fewer moving parts for App Review |
| `react-native.config.js` keeps gesture-handler and reanimated out of iOS autolinking | npm still installs them as peers of expo-router's drawer (not used); without linking, their start-up code never runs. The JS bundle contains neither (checked with the source map) |
| react-native-worklets stays linked | expo-modules-core's `ExpoModulesWorkletsAdapter` and @expo/ui's optional worklets import expect it; excluding it risks a build failure |
| The widget module loads lazily, and the root layout has an `ErrorBoundary` | A JS render error shows a message instead of closing the app |

Still to verify on the phone with the next TestFlight build.
