# Mundfuld

Danish calorie and nutrition tracker: log a meal with a photo, your voice, or both.
The AI recognises foods and amounts; nutrition values always come from Frida (DTU) and Open Food Facts, never from the model.

> Work in progress. The full specification is in [SPEC.md](SPEC.md); the portfolio README is written in milestone M10.

## Run locally

Requires Node 24.

```sh
npm install
cp .env.example .env   # fill in values as milestones need them
npm run dev            # api on :3000, web on :4200 (proxies /api)
```

Other commands: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.
