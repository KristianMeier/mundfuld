import app from './index.js';

// Local development only. On Vercel the app runs as a function (see /api/index.ts).
// API_PORT (not PORT) so tools that set PORT for the web dev server don't collide.
// Must match the target in apps/web/proxy.conf.json.
const port = Number(process.env['API_PORT'] ?? 3000);

app.listen(port, () => {
  console.log(`mundfuld-api listening on http://localhost:${port}`);
});
