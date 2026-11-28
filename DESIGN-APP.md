# DESIGN-APP.md – Mundfuld iOS/Android app

> The mobile app's own design direction. It **replaces the "Components", "Motion" and "Layout" parts of
> `DESIGN.md` for `apps/mobile`**. Brand (name, mark, accent green, the spruce "plate", the macro colours)
> stays shared with the web app. Everything else in the app follows the platform: Apple's Human Interface
> Guidelines on iOS (iOS 26, Liquid Glass) and Material 3 on Android.
>
> Written 28 Nov 2026 after reviewing a TestFlight screen recording that looked like the website
> (underlined links, text navigation, full-page spinners, no native navigation).

## Why

1. **App Review 4.2 (Minimum Functionality):** the app must offer "features, content, and UI that elevate it
   beyond a repackaged website". A React Native app that *looks* like the website is a risk even though it
   is native. Native navigation, native controls and features a website cannot have (widget, Siri, Health)
   remove that doubt.
2. **Portfolio:** "It feels like an Apple app" is what people notice in 10 seconds.

## Principles

1. **System first.** Use the platform's own components before drawing our own: tab bar, navigation bar,
   large titles, sheets, menus, segmented controls, switches, date pickers, swipe actions, haptics.
   Draw custom UI only where it carries the brand (the plate) or there is no system component.
2. **Brand in two places only:** the accent tint (`#1f7363` / dark `#5cc4ae`) and the plate. Everything
   else uses semantic system colours, so light/dark mode, Increase Contrast and Liquid Glass just work.
3. **Dynamic Type everywhere.** Text uses system text styles and scales with the user's setting
   (test at the largest accessibility size).
4. **Never a blank screen.** Cached data shows instantly; skeletons only on first launch.
5. **Voice and camera are the stars.** Logging must feel like using the iPhone's own camera/voice memo,
   not a web form with a "Start" button.

## Navigation

### Tabs – `expo-router/native-tabs` (real `UITabBarController`, Liquid Glass on iOS 26)

| Tab | Label | SF Symbol (default / selected) | Android (Material symbol) |
|---|---|---|---|
| Diary | I dag | `fork.knife.circle` / `fork.knife.circle.fill` | `restaurant` |
| History | Historik | `chart.bar` / `chart.bar.fill` | `bar_chart` |
| Search | Søg | system search tab (`role="search"` if supported) | `search` |
| Settings | Indstillinger | `gearshape` / `gearshape.fill` | `settings` |

- Remove the custom JS `TabBar` and the green "Log mad" pill. A custom pill in a native tab bar breaks
  Liquid Glass and looks non-native.
- **"Log mad" moves to:** (a) a prominent bottom toolbar button on the diary (Expo Router Toolbar API,
  bottom placement, glass) with a mic + label, and (b) a `plus` button in the diary's navigation bar.
- Verify the Native Tabs and Toolbar APIs against the SDK 58 docs before building (beta APIs).

### Stack and headers – native stack (`react-native-screens`)

- Every tab root has a **native large title** (`headerLargeTitle: true`) that collapses into a blurred
  inline title on scroll (`headerTransparent` + blur / scroll-edge appearance on iOS 26).
- Back is the **system back button + swipe-from-edge**. No "← Tilbage" links anywhere.
- Header buttons use SF Symbols (`expo-symbols`) via `headerRight`/toolbar items, never text links.

### Diary date navigation

- Title is the day ("I dag", "I går", "Torsdag 26. nov.").
- Swipe horizontally between days (pager). A small calendar button in the nav bar opens a **native date
  picker** in a popover/sheet. "I dag" button appears only when another day is shown.

### Modal flows – native sheets (`presentation: 'formSheet'` with detents, grabber visible)

| Flow | Presentation |
|---|---|
| Log mad (choose mode, record, type) | `formSheet`, detents medium → large |
| Review ("Er det rigtigt?") | same sheet, pushed inside it, large detent |
| Ret mængde / edit diary entry | `formSheet`, medium detent |
| Stregkode | `fullScreenModal` with live camera |
| Foto | `fullScreenModal` with live camera (shutter button), gallery button bottom-left |
| Mål, Privatliv, Kilder | pushed screens in the Settings stack |

## Screens

### I dag (diary)
- **Plate** stays the brand moment: spruce card, calorie ring, three macro rows. The ring animates once
  on load; tapping the plate opens a detail sheet (macros vs goals, sources – see TODO 8.1).
- **Meals as an inset-grouped list** (like Settings/Health): section header "Morgenmad · 464 kcal",
  rows with name (2 lines max), amount (secondary), kcal (trailing, tabular).
- **Swipe actions** on a row: trailing "Slet" (destructive), leading "Flyt". **Long press** = native
  context menu with preview: Ret mængde, Flyt til…, Føj til favoritter, Slet.
- Section footer button "Tilføj" (SF `plus.circle.fill`, accent). "Samme som i går" and "Gem som måltid"
  move into a section `ellipsis.circle` menu – not underlined text.
- Empty day: SF Symbol `mic.circle` in an icon well + "Sig, hvad du har spist" + the Log button.

### Log mad (sheet)
- Native **segmented control** at the top: Tal · Foto · Foto + tale · Skriv (SF Symbols above labels if
  the control supports it, otherwise text only).
- **Tal:** big round mic button (hold to talk *or* tap to toggle), live waveform, timer, haptic on start
  and stop. Transcript appears live below with "Ret" before sending (unless "Send automatisk").
- **Foto:** opens the camera directly (no intermediate "Tag billede" screen).
- **Skriv:** multiline field with the keyboard up immediately; "Find maden" in the keyboard toolbar.
- Progress: step text ("Lytter…", "Kigger på billedet…", "Finder varer…") with a native activity
  indicator inside the sheet – never a blank screen.

### Review
- Inset-grouped list, one row per item: name, amount, kcal/protein. Low confidence → yellow
  `exclamationmark.circle` + "Er det rigtigt?" secondary text.
- Tap row → push "Vælg vare" (alternatives + search). Amount via native stepper + unit menu.
- Bottom: one prominent "Gem i dagbogen" button (glass/filled), meal chosen with a native menu button
  ("Frokost ⌄"). Success = haptic `success` + sheet dismisses + the new rows highlight briefly in the diary.

### Søg (tab)
- Native search bar in the navigation bar (`headerSearchBarOptions`), scope bar or segmented filter
  "Alt · Favoritter · Gemte måltider". Sections: Seneste, Favoritter, Gemte måltider.
- Row trailing: kcal per 100 g; source shown as a small secondary label ("FCDB", "Open Food Facts").
- Barcode button (`barcode.viewfinder`) in the nav bar.

### Historik
- Native segmented control "Uge · Måned". Chart drawn by us (Victory Native / Skia or SVG) in a card,
  goal line dashed. Week navigation by swipe + chevron buttons in the nav bar. Data cached; never a spinner page.

### Indstillinger
- **Native grouped Form** (Expo UI SwiftUI `Form`/`List` on iOS, Compose on Android) – real rows with icon
  wells, toggles (`Switch`), pickers (Tema: System/Lys/Mørk as a menu picker), disclosure chevrons.
- Groups: Mål · Logning (Send automatisk) · Udseende · Beta-features · Dine data (Eksportér, Slet konto
  in red) · Om (Privatliv, Kilder og licenser, version) · Log ud.

### Login / sign-up
- Full-bleed brand screen: mark + wordmark on spruce, "Sign in with Apple" (system button) first,
  then email. "Prøv uden at oprette konto" as a plain button below.

## Visual language (app)

| Thing | App rule |
|---|---|
| Font | **SF Pro (system font)** with Dynamic Type for all UI text. Big numbers on the plate: SF Pro Rounded (via Expo UI / system `rounded` design) with tabular figures. Figtree stays for the web and the wordmark image only. |
| Colours | `PlatformColor` semantic colours (`label`, `secondaryLabel`, `systemGroupedBackground`, `secondarySystemGroupedBackground`, `separator`). App tint = accent green. Plate and macro colours from `DESIGN.md`. |
| Icons | **SF Symbols** (`expo-symbols`) on iOS; Material symbols on Android. Lucide only on web. |
| Shapes | System list/sheet corner radii. Only the plate keeps its own 28 radius. |
| Spacing | System list insets and margins (layout margins, readable content width). |
| Haptics | `expo-haptics`: selection on segmented/tab changes, light impact on mic start/stop and barcode found, success on save, warning on delete confirm. |
| Motion | System transitions only (push, sheet, context menu). Ring animation once. Respect Reduce Motion. |
| Links | Never underlined text in the app. Actions are buttons, rows or menu items. |

## Native-only features (strongest 4.2 insurance – pick at least two before review)

1. **Home Screen + Lock Screen widget** (`expo-widgets`, stable since SDK 56): ring with "kcal tilbage"
   + protein; medium size adds a "Log mad" button that deep-links to `mundfuld://log?mode=voice`.
   Updated after every save.
2. **App icon quick actions** (long-press the icon): "Log med stemme", "Tag billede", "Scan stregkode".
3. **Siri / Shortcuts (App Intents):** "Log mad i Mundfuld" opens the voice sheet. Verify the current
   Expo approach before building.
4. **Apple Health (optional, later):** write dietary energy and protein after save (opt-in, privacy
   policy + App Privacy labels must be updated; asks Kristian first – privacy decision).

## Android

Same structure with Material 3: native bottom navigation via Native Tabs, top app bar, modal bottom
sheets, Material symbols, system back gesture. Do not copy iOS-only patterns (large titles, SF Symbols).

## What changes in the code (for Claude Code)

1. New packages (all via `npx.cmd expo install`, then a **new EAS build** – new native modules):
   `expo-symbols`, `expo-haptics`, `@expo/ui`, `expo-widgets` (widget step), `react-native-gesture-handler`
   + `react-native-reanimated` (swipe rows/pager) – check each against SDK 58 docs first.
2. Replace `src/app/(tabs)/_layout.tsx` + `components/tab-bar.tsx` with Native Tabs; add native stack
   layouts per tab with large titles.
3. Move `log`, `barcode`, review and edit flows to sheet / full-screen modal routes.
4. Replace custom buttons/links/rows in `components/ui.tsx` with system components; keep `plate.tsx`.
5. Theme: `src/theme/tokens.ts` → semantic `PlatformColor`s for surfaces/text; keep brand tokens.
6. Update `DESIGN.md` so it says the app follows this file, and update `docs/app-store.md` screenshots
   list after the redesign.
7. Build order (each step shippable to TestFlight): **A** tabs + headers + sheets → **B** lists, swipe,
   menus, haptics, SF Symbols → **C** camera/voice polish → **D** widget + quick actions → **E** Siri.

## Acceptance

- [ ] No underlined text, no "← Tilbage", no text-link navigation anywhere in the app.
- [ ] Tab bar and navigation bars are system components (Liquid Glass on iOS 26).
- [ ] Every flow that is not a top-level destination is a sheet or a pushed screen with swipe-back.
- [ ] No full-screen spinner after first launch; switching tabs/weeks/days shows content immediately.
- [ ] Dynamic Type: all screens usable at the largest accessibility text size; VoiceOver labels on all
      icon buttons.
- [ ] Light, dark and Increase Contrast checked on a real iPhone.
- [ ] At least two native-only features from the list above are in the build sent to App Review.
