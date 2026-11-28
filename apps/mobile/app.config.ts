import type { ConfigContext, ExpoConfig } from 'expo/config';
import {
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} from 'expo/config-plugins';

// The app has no @types/node (it is a React Native project); app.config.ts runs in Node, so the
// two fs functions the widget plugin needs are typed by hand.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as {
  existsSync(path: string): boolean;
  writeFileSync(path: string, data: string): void;
};

/**
 * app.json plus the parts of "Fortsæt med Google/Apple" that must stay out of a build until
 * the keys exist (docs/social-login-setup.md):
 * - Google Sign-In's config plugin refuses to run without an iOS URL scheme, which is the iOS
 *   client id reversed. Added only when EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is set.
 * - Sign in with Apple's entitlement (`ios.usesAppleSignIn`) and plugin only when
 *   EXPO_PUBLIC_APPLE_SIGN_IN=true, so an iOS build never asks for a capability that is not
 *   enabled on the App ID yet.
 * Set the variables in EAS (environment variables for the build profile) or apps/mobile/.env.local.
 */
export function googleIosUrlScheme(iosClientId: string | undefined): string | undefined {
  const id = (iosClientId ?? '').trim();
  const suffix = '.apps.googleusercontent.com';
  if (!id.endsWith(suffix)) return undefined;
  return `com.googleusercontent.apps.${id.slice(0, -suffix.length)}`;
}

export function withSocialLogin(config: ExpoConfig, env: NodeJS.ProcessEnv): ExpoConfig {
  const plugins = [...(config.plugins ?? [])];
  const scheme = googleIosUrlScheme(env['EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID']);
  if (scheme) plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: scheme }]);
  const apple = (env['EXPO_PUBLIC_APPLE_SIGN_IN'] ?? '').trim().toLowerCase() === 'true';
  if (apple) plugins.push('expo-apple-authentication');
  const result: ExpoConfig = {
    ...config,
    ios: { ...config.ios, ...(apple ? { usesAppleSignIn: true } : {}) },
    plugins,
  };
  // SDK 58 applies an installed module's config plugin automatically, so expo-apple-authentication
  // adds the Sign in with Apple entitlement even when it is not listed. Strip it while Apple
  // sign-in is off: the App ID's provisioning profile does not have the capability yet.
  return apple
    ? result
    : withEntitlementsPlist(result, (c) => {
        delete c.modResults['com.apple.developer.applesignin'];
        return c;
      });
}

/** expo-widgets' iOS target (its default name; the folder under ios/ and the Xcode target). */
export const WIDGET_TARGET = 'ExpoWidgetsTarget';

type PrivacyManifest = NonNullable<NonNullable<ExpoConfig['ios']>['privacyManifests']>;

/**
 * The widget extension's own PrivacyInfo.xcprivacy: no tracking, collects nothing (it only shows
 * what the app wrote to the App Group), and the app's required-reason API list minus the reasons
 * only the app has (3B52.1 = files the user picked; DiskSpace = the offline queue/file system).
 */
export function widgetPrivacyManifest(app: PrivacyManifest | undefined): string {
  const appOnly = new Set(['3B52.1']);
  const apiTypes = (app?.NSPrivacyAccessedAPITypes ?? [])
    .filter((t) => t.NSPrivacyAccessedAPIType !== 'NSPrivacyAccessedAPICategoryDiskSpace')
    .map((t) => ({
      type: t.NSPrivacyAccessedAPIType,
      reasons: t.NSPrivacyAccessedAPITypeReasons.filter((r) => !appOnly.has(r)),
    }))
    .filter((t) => t.reasons.length > 0);
  const entries = apiTypes
    .map(
      (t) => `\t\t<dict>
\t\t\t<key>NSPrivacyAccessedAPIType</key>
\t\t\t<string>${t.type}</string>
\t\t\t<key>NSPrivacyAccessedAPITypeReasons</key>
\t\t\t<array>
${t.reasons.map((r) => `\t\t\t\t<string>${r}</string>`).join('\n')}
\t\t\t</array>
\t\t</dict>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>NSPrivacyAccessedAPITypes</key>
\t<array>
${entries}
\t</array>
\t<key>NSPrivacyCollectedDataTypes</key>
\t<array/>
\t<key>NSPrivacyTracking</key>
\t<false/>
\t<key>NSPrivacyTrackingDomains</key>
\t<array/>
</dict>
</plist>
`;
}

/**
 * App Store fixes for expo-widgets (docs/decisions/r1-compliance.md):
 * - expo-widgets always sets NSSupportsLiveActivities (+ FrequentUpdates) in the app's
 *   Info.plist. We have no Live Activities, so both keys are removed.
 * - The widget extension is its own bundle and reads the App Group's UserDefaults, so it gets
 *   its own PrivacyInfo.xcprivacy (written into ios/ExpoWidgetsTarget/ and added to the
 *   target's Resources phase). expo-widgets recreates that folder in its own dangerous mod; ours
 *   runs after it because this plugin is applied before app.json's plugins.
 */
export function withWidgetCompliance(config: ExpoConfig): ExpoConfig {
  let next = withInfoPlist(config, (c) => {
    delete c.modResults['NSSupportsLiveActivities'];
    delete c.modResults['NSSupportsLiveActivitiesFrequentUpdates'];
    return c;
  });
  const manifest = widgetPrivacyManifest(config.ios?.privacyManifests);
  next = withDangerousMod(next, [
    'ios',
    (c) => {
      const dir = `${c.modRequest.platformProjectRoot}/${WIDGET_TARGET}`;
      if (fs.existsSync(dir)) fs.writeFileSync(`${dir}/PrivacyInfo.xcprivacy`, manifest);
      return c;
    },
  ]);
  return withXcodeProject(next, (c) => {
    addWidgetPrivacyManifest(c.modResults as unknown as XcodeProject);
    return c;
  });
}

type PbxEntry = { value: string; comment?: string };
type XcodeProject = {
  hash: { project: { objects: Record<string, Record<string, unknown>> } };
  findTargetKey(name: string): string | null;
  findPBXGroupKey(criteria: { name: string }): string | undefined;
  getPBXGroupByKey(key: string): { children: PbxEntry[] } | undefined;
  pbxNativeTargetSection(): Record<string, { buildPhases?: PbxEntry[] }>;
  addBuildPhase(files: string[], type: string, comment: string, target: string): unknown;
  generateUuid(): string;
};

/**
 * Adds ExpoWidgetsTarget/PrivacyInfo.xcprivacy to the widget target's own Resources phase (by
 * hand: the xcode library's addResourceFile falls back to the app target's phase when the
 * extension has none, which would copy a second PrivacyInfo.xcprivacy into the app bundle).
 */
export function addWidgetPrivacyManifest(project: XcodeProject): void {
  const name = 'PrivacyInfo.xcprivacy';
  const objects = project.hash.project.objects;
  const targetUuid = project.findTargetKey(WIDGET_TARGET);
  const groupKey = project.findPBXGroupKey({ name: WIDGET_TARGET });
  const group = groupKey ? project.getPBXGroupByKey(groupKey) : undefined;
  const target = targetUuid ? project.pbxNativeTargetSection()[targetUuid] : undefined;
  if (!targetUuid || !group || !target) return;
  if (group.children.some((child) => child.comment === name)) return;
  const resourcesPhase = () =>
    (target.buildPhases ?? []).find((phase) => objects['PBXResourcesBuildPhase']?.[phase.value]);
  if (!resourcesPhase())
    project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', targetUuid);
  const phaseRef = resourcesPhase();
  if (!phaseRef) return;
  const phase = objects['PBXResourcesBuildPhase']![phaseRef.value] as { files: PbxEntry[] };

  const fileRef = project.generateUuid();
  objects['PBXFileReference']![fileRef] = {
    isa: 'PBXFileReference',
    lastKnownFileType: 'text.xml',
    path: name,
    sourceTree: '"<group>"',
  };
  objects['PBXFileReference']![`${fileRef}_comment`] = name;
  group.children.push({ value: fileRef, comment: name });

  const buildFile = project.generateUuid();
  objects['PBXBuildFile']![buildFile] = { isa: 'PBXBuildFile', fileRef, fileRef_comment: name };
  objects['PBXBuildFile']![`${buildFile}_comment`] = `${name} in Resources`;
  phase.files.push({ value: buildFile, comment: `${name} in Resources` });
}

export default ({ config }: ConfigContext): ExpoConfig =>
  withWidgetCompliance(withSocialLogin(config as ExpoConfig, process.env));
