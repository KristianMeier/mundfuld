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

## Correction, 30 Nov 2026: the diagnosis above was wrong

Build 8 (without gesture-handler and reanimated) crashes with the same exception backtrace.
gesture-handler was only waiting on a lock on another thread in the build 7 log; nothing in that log
named the throwing module. **Root cause: unknown.**

What the logs do show (RN 0.88.1 source):
- A void TurboModule method on a background queue throws; `RCTTurboModule.mm:544` wraps and rethrows
  it, so the module's own frames are gone. The wrapper's reason is "Module.method raised an
  exception: ...", but TestFlight .crash files leave the reason out.
- One candidate is a fatal JS error: once the runtime is ready, `ExceptionsManager.js` calls the void
  TurboModule method `reportException`, and `RCTFatal` throws in release builds. Not confirmed.
- Build 8 lived about 5 s and was creating its first SVG nodes on the JS thread when it died.
- Appearance and WebSocket run on the main queue, so they do not match; StatusBar's setters
  dispatch to main themselves.

Next: the exception reason from the phone's own .ips file (Settings > Privacy & Security >
Analytics & Improvements > Analytics Data), or a build that shows the fatal JS error.

## Likely cause, 30 Nov 2026 (not yet confirmed on a phone)

The phone's .ips has no reason either, but names the queue (`com.meta.react.turbomodulemanager.queue`).

1. `createWidget(..., { progress: null })`: expo-modules-jsi `getAny()` turns null into `NSNull`
   (read in the source), and `WidgetObject.init` writes the dictionary to UserDefaults, which does
   not accept NSNull. That the resulting exception reaches JS as an error is inferred.
2. Metro's `guardedLoadModule` catches what a module throws while loading and calls
   `ErrorUtils.reportFatalError`, so the try/catch around `require('./today-widget')` did not help.
   Reproduced in Node with the Metro runtime from our own production bundle.
3. A fatal JS error ends in `ExceptionsManager.reportException` → `RCTFatal` on that queue.

Build 7 loaded the widget at start (crash after 0.4 s), build 8 after the session check (5 s).

Fixes: no null in widget props (`progress` is left out); `today-widget.tsx` catches a failing
`createWidget` itself; `fatal-errors.ts` shows a fatal JS error in release builds instead of closing
the app, so the text is readable if this was not the (only) cause.
