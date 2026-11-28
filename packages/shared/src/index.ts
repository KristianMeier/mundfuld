export * from './api-error.js';
export * from './foods.js';
export * from './health.js';
export * from './nutrition.js';
export * from './profile.js';
export * from './diary.js';
export * from './parse.js';
export * from './history.js';
export * from './me.js';
export * from './barcode.js';
export * from './saved-meals.js';
export * from './demo.js';
export * from './icons.js';
export * from './beta.js';
export * from './activities.js';
// The .FIT parser (fit.ts) is NOT exported here: it pulls in the 1 MB FIT SDK profile, so the
// apps import '@mundfuld/shared/fit' lazily and the API never bundles it.
