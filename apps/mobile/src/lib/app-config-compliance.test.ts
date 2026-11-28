import appJson from '../../app.json';
import { WIDGET_TARGET, addWidgetPrivacyManifest, widgetPrivacyManifest } from '../../app.config';

type Objects = Record<string, Record<string, unknown>>;

/** A tiny stand-in for the xcode library's project: one app target and the widget target. */
function fakeProject(widgetHasResources: boolean) {
  const objects: Objects = {
    PBXFileReference: {},
    PBXBuildFile: {},
    PBXGroup: { G1: { children: [] as { value: string; comment?: string }[] } },
    PBXResourcesBuildPhase: {
      APP_RES: { files: [] as unknown[] },
      ...(widgetHasResources ? { W_RES: { files: [] as unknown[] } } : {}),
    },
    PBXNativeTarget: {
      APP: { buildPhases: [{ value: 'APP_RES', comment: 'Resources' }] },
      W: {
        buildPhases: widgetHasResources ? [{ value: 'W_RES', comment: 'Resources' }] : [],
      },
    },
  };
  let n = 0;
  const targets = objects['PBXNativeTarget'] as Record<
    string,
    { buildPhases: { value: string; comment?: string }[] }
  >;
  return {
    objects,
    hash: { project: { objects } },
    findTargetKey: (name: string) => (name === WIDGET_TARGET ? 'W' : null),
    findPBXGroupKey: ({ name }: { name: string }) => (name === WIDGET_TARGET ? 'G1' : undefined),
    getPBXGroupByKey: (key: string) =>
      objects['PBXGroup']![key] as { children: { value: string; comment?: string }[] },
    pbxNativeTargetSection: () => targets,
    addBuildPhase: (_files: string[], type: string, comment: string, target: string) => {
      objects[type]!['NEW_RES'] = { files: [] };
      targets[target]!.buildPhases.push({ value: 'NEW_RES', comment });
    },
    generateUuid: () => `U${++n}`,
  };
}

describe('widget PrivacyInfo.xcprivacy', () => {
  it('declares no tracking and only the reasons the widget can have', () => {
    const xml = widgetPrivacyManifest(appJson.expo.ios.privacyManifests);
    expect(xml).toContain('<key>NSPrivacyTracking</key>\n\t<false/>');
    expect(xml).toContain('<string>1C8F.1</string>'); // App Group defaults
    expect(xml).toContain('<string>C617.1</string>');
    expect(xml).toContain('<string>35F9.1</string>');
    expect(xml).not.toContain('3B52.1'); // document picker – app only
    expect(xml).not.toContain('DiskSpace');
    expect(xml).toContain('<key>NSPrivacyCollectedDataTypes</key>\n\t<array/>');
  });

  it('adds the file to the widget target’s own Resources phase, never the app’s', () => {
    const project = fakeProject(false);
    addWidgetPrivacyManifest(project);
    const res = project.objects['PBXResourcesBuildPhase']!;
    expect((res['APP_RES'] as { files: unknown[] }).files).toHaveLength(0);
    expect((res['NEW_RES'] as { files: unknown[] }).files).toHaveLength(1);
    // Idempotent: a second prebuild does not add it twice.
    addWidgetPrivacyManifest(project);
    expect((res['NEW_RES'] as { files: unknown[] }).files).toHaveLength(1);
  });

  it('reuses an existing widget Resources phase', () => {
    const project = fakeProject(true);
    addWidgetPrivacyManifest(project);
    const res = project.objects['PBXResourcesBuildPhase']!;
    expect((res['W_RES'] as { files: unknown[] }).files).toHaveLength(1);
    expect(res['NEW_RES']).toBeUndefined();
  });
});

describe('app privacy manifest (app.json)', () => {
  it('has no tracking and the required-reason APIs from docs/decisions/r1-compliance.md', () => {
    const m = appJson.expo.ios.privacyManifests;
    expect(m.NSPrivacyTracking).toBe(false);
    const reasons = Object.fromEntries(
      m.NSPrivacyAccessedAPITypes.map((t) => [
        t.NSPrivacyAccessedAPIType.replace('NSPrivacyAccessedAPICategory', ''),
        t.NSPrivacyAccessedAPITypeReasons,
      ]),
    );
    expect(reasons).toEqual({
      UserDefaults: ['CA92.1', '1C8F.1'],
      FileTimestamp: ['C617.1', '3B52.1'],
      SystemBootTime: ['35F9.1'],
      DiskSpace: ['E174.1', '85F4.1'],
    });
    expect(m.NSPrivacyCollectedDataTypes.every((d) => !d.NSPrivacyCollectedDataTypeTracking)).toBe(
      true,
    );
  });
});
