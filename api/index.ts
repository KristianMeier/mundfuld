// Vercel Function entry point. All /api/* requests are rewritten here (see vercel.json)
// and handled by the Express app, which keeps the original URL.
export { default } from '../apps/api/src/index.js';
