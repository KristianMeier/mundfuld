// Metro config for apps/mobile (see docs/decisions/M11.md, decision 3).
//
// apps/mobile is NOT an npm workspace (React Native and Angular must not share hoisted
// node_modules), so Expo's automatic monorepo setup does not apply. We consume
// packages/shared straight from its TypeScript source instead:
//  - watchFolders lets Metro see files in packages/shared/src,
//  - '@mundfuld/shared' resolves to packages/shared/src/index.ts,
//  - inside packages/shared, NodeNext-style './x.js' imports resolve to './x.ts',
//  - bare imports from packages/shared (only 'zod/mini') resolve from apps/mobile/node_modules,
//    so the app always bundles its own copy of zod, never the root workspace's.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, '../../packages/shared');
const sharedSrc = path.join(sharedRoot, 'src');
const sharedEntry = path.join(sharedSrc, 'index.ts');
// '@mundfuld/shared/fit': the on-device .FIT parser (its bare imports – @garmin/fitsdk, fflate –
// also resolve from apps/mobile/node_modules, see below).
const sharedFit = path.join(sharedSrc, 'fit.ts');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [...(config.watchFolders ?? []), sharedSrc];

const isInside = (file, dir) => {
  const rel = path.relative(dir, file);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@mundfuld/shared') {
    return { type: 'sourceFile', filePath: sharedEntry };
  }
  if (moduleName === '@mundfuld/shared/fit') {
    return { type: 'sourceFile', filePath: sharedFit };
  }
  if (context.originModulePath && isInside(context.originModulePath, sharedSrc)) {
    if (moduleName.startsWith('.')) {
      const tsName = moduleName.endsWith('.js') ? moduleName.slice(0, -3) : moduleName;
      return context.resolveRequest(context, tsName, platform);
    }
    // Resolve bare imports (zod/mini) as if they came from the app itself.
    return context.resolveRequest(
      { ...context, originModulePath: path.join(projectRoot, 'package.json') },
      moduleName,
      platform,
    );
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
