/**
 * Builds OFF test fixtures from Kristian's barcode photos (M7).
 *
 *   npx tsx --conditions=@mundfuld/source --env-file=.env scripts/read-barcodes.ts [--decode-only]
 *
 * 1. Decodes the barcode in each JPG in pictures-and-voice/pictures-of-barcodes/ in Node
 *    (jpeg-js → grayscale → @zxing/library; several scales, crops and both binarizers).
 * 2. Looks each unique code up on OFF STAGING (OFF_BASE_URL, basic auth off:off), sequentially,
 *    at most 10 per minute. Only codes staging doesn't know are tried once on production
 *    (world.openfoodfacts.org), at the same pace.
 * 3. Saves each response (only the fields we request; nutriments trimmed to the keys we read) as
 *    apps/api/test/fixtures/off/<code>.json and writes INDEX.md (Danish). Fixtures that already
 *    exist (e.g. the three from data/info-about-FCDB-and-OFF.md section 3) are never overwritten.
 *
 * Never invents values: whatever OFF returns is stored as-is. OFF_USER_AGENT is never printed.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';
import jpeg from 'jpeg-js';
import { normalizeBarcode } from '@mundfuld/shared';
import { OFF_NUTRIMENT_KEYS, OFF_PRODUCT_FIELDS } from '../apps/api/src/services/off.js';

const PHOTOS = 'pictures-and-voice/pictures-of-barcodes';
const OUT = 'apps/api/test/fixtures/off';
const PRODUCTION = 'https://world.openfoodfacts.org';
const MIN_GAP_MS = 6_500; // ≤ 10 calls per minute

type Gray = { data: Uint8ClampedArray; width: number; height: number };

function toGray(rgba: Uint8Array, width: number, height: number, factor: number): Gray {
  const w = Math.floor(width / factor);
  const h = Math.floor(height / factor);
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy++) {
        const row = (y * factor + dy) * width;
        for (let dx = 0; dx < factor; dx++) {
          const i = (row + x * factor + dx) * 4;
          sum += (rgba[i]! * 299 + rgba[i + 1]! * 587 + rgba[i + 2]! * 114) / 1000;
        }
      }
      out[y * w + x] = sum / (factor * factor);
    }
  }
  return { data: out, width: w, height: h };
}

function crop(g: Gray, x0: number, y0: number, w: number, h: number): Gray {
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++)
    out.set(g.data.subarray((y0 + y) * g.width + x0, (y0 + y) * g.width + x0 + w), y * w);
  return { data: out, width: w, height: h };
}

function rotate90(g: Gray): Gray {
  const out = new Uint8ClampedArray(g.data.length);
  for (let y = 0; y < g.height; y++) {
    for (let x = 0; x < g.width; x++)
      out[x * g.height + (g.height - 1 - y)] = g.data[y * g.width + x]!;
  }
  return { data: out, width: g.height, height: g.width };
}

const reader = new MultiFormatReader();
const hints = new Map<DecodeHintType, unknown>([
  [
    DecodeHintType.POSSIBLE_FORMATS,
    [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E],
  ],
  [DecodeHintType.TRY_HARDER, true],
]);
reader.setHints(hints);

function tryDecode(g: Gray): string | null {
  for (const Binarizer of [HybridBinarizer, GlobalHistogramBinarizer]) {
    try {
      const source = new RGBLuminanceSource(g.data, g.width, g.height);
      // decode() without hints would reset them to "all formats"; pass them every time.
      const result = reader.decode(new BinaryBitmap(new Binarizer(source)), hints);
      const code = normalizeBarcode(result.getText());
      if (code) return code;
    } catch {
      // NotFoundException etc. – try the next variant
    }
  }
  return null;
}

/** Tries whole image at several scales, then halves/quadrants/centre, each also rotated 90°. */
function decodePhoto(path: string): { code: string | null; attempt: string } {
  const img = jpeg.decode(readFileSync(path), { useTArray: true, maxMemoryUsageInMB: 1024 });
  const memo = new Map<number, Gray>();
  const scaled = (f: number): Gray => {
    if (!memo.has(f)) memo.set(f, toGray(img.data, img.width, img.height, f));
    return memo.get(f)!;
  };
  const attempts: [string, () => Gray][] = [];
  for (const f of [4, 6, 3, 8, 2]) {
    attempts.push([`scale 1/${f}`, () => scaled(f)]);
  }
  for (const f of [2, 3, 4]) {
    const base = () => scaled(f);
    attempts.push([
      `centre 1/${f}`,
      () => {
        const g = base();
        return crop(
          g,
          Math.floor(g.width / 4),
          Math.floor(g.height / 4),
          Math.floor(g.width / 2),
          Math.floor(g.height / 2),
        );
      },
    ]);
    for (const [name, fx, fy, fw, fh] of [
      ['top half', 0, 0, 1, 0.5],
      ['bottom half', 0, 0.5, 1, 0.5],
      ['left half', 0, 0, 0.5, 1],
      ['right half', 0.5, 0, 0.5, 1],
      ['middle band', 0, 0.3, 1, 0.4],
    ] as const) {
      attempts.push([
        `${name} 1/${f}`,
        () => {
          const g = base();
          return crop(
            g,
            Math.floor(g.width * fx),
            Math.floor(g.height * fy),
            Math.floor(g.width * fw),
            Math.floor(g.height * fh),
          );
        },
      ]);
    }
  }
  for (const [name, make] of attempts) {
    const g = make();
    const code = tryDecode(g) ?? tryDecode(rotate90(g));
    if (code) return { code, attempt: name };
  }
  return { code: null, attempt: 'none' };
}

function trim(body: Record<string, unknown>): Record<string, unknown> {
  const product = body['product'] as Record<string, unknown> | undefined;
  const out: Record<string, unknown> = {
    code: body['code'],
    status: body['status'],
    ...(body['status_verbose'] ? { status_verbose: body['status_verbose'] } : {}),
  };
  if (product) {
    const p: Record<string, unknown> = {};
    for (const f of OFF_PRODUCT_FIELDS) {
      if (product[f] === undefined) continue;
      if (f === 'nutriments') {
        const n = product[f] as Record<string, unknown>;
        p[f] = Object.fromEntries(
          OFF_NUTRIMENT_KEYS.filter((k) => n[k] !== undefined).map((k) => [k, n[k]]),
        );
      } else p[f] = product[f];
    }
    out['product'] = p;
  }
  return out;
}

let lastCall = 0;
async function offGet(
  base: string,
  code: string,
): Promise<{ http: number; body: Record<string, unknown> | null }> {
  const wait = lastCall + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const headers: Record<string, string> = {
    'User-Agent': process.env['OFF_USER_AGENT']!,
    Accept: 'application/json',
  };
  if (new URL(base).hostname.endsWith('openfoodfacts.net')) {
    headers['Authorization'] = `Basic ${Buffer.from('off:off').toString('base64')}`;
  }
  const url = `${base.replace(/\/+$/, '')}/api/v2/product/${code}.json?fields=${OFF_PRODUCT_FIELDS.join(',')}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (res.status === 429 || res.status === 503)
    throw new Error(`OFF answered ${res.status} – stopping (no retries)`);
  let body: Record<string, unknown> | null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }
  return { http: res.status, body };
}

const found = (r: { http: number; body: Record<string, unknown> | null }) =>
  r.http !== 404 &&
  r.body !== null &&
  r.body['status'] !== 0 &&
  typeof r.body['product'] === 'object';

async function main(): Promise<void> {
  const decodeOnly = process.argv.includes('--decode-only');
  const staging = process.env['OFF_BASE_URL'];
  if (!decodeOnly && (!process.env['OFF_USER_AGENT'] || !staging?.includes('openfoodfacts.net'))) {
    throw new Error('Set OFF_USER_AGENT and OFF_BASE_URL (staging, openfoodfacts.net) in .env');
  }

  const photos = readdirSync(PHOTOS)
    .filter((f) => /\.jpe?g$/i.test(f))
    .sort();
  const decoded: { photo: string; code: string | null; attempt: string }[] = [];
  const { error: consoleError, warn: consoleWarn, log: consoleLog } = console;
  for (const photo of photos) {
    // @zxing/library logs every failed attempt
    console.error = console.warn = console.log = () => {};
    const r = decodePhoto(join(PHOTOS, photo));
    Object.assign(console, { error: consoleError, warn: consoleWarn, log: consoleLog });
    decoded.push({ photo, ...r });
    console.log(`${photo}: ${r.code ?? 'not decoded'} (${r.attempt})`);
  }
  const ok = decoded.filter((d) => d.code);
  console.log(`\nDecoded ${ok.length} of ${photos.length} photos`);
  if (decodeOnly) return;

  type Lookup = { server: string; found: boolean; name: string | null; existing: boolean };
  // Earlier runs are remembered (incl. "not found"), so re-running never repeats OFF calls.
  const logFile = join(OUT, 'lookups.json');
  const previous = existsSync(logFile)
    ? (JSON.parse(readFileSync(logFile, 'utf8')) as Record<string, Lookup>)
    : {};
  const lookups = new Map<string, Lookup>(Object.entries(previous));
  const codes = [...new Set(ok.map((d) => d.code!))];
  for (const code of codes) {
    const file = join(OUT, `${code}.json`);
    if (lookups.has(code)) continue;
    if (existsSync(file)) {
      const body = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const p = body['product'] as Record<string, unknown> | undefined;
      lookups.set(code, {
        server: 'eksisterende fixture',
        found: body['status'] !== 0,
        name: (p?.['product_name_da'] ?? p?.['product_name'] ?? null) as string | null,
        existing: true,
      });
      continue;
    }
    let server = staging!;
    let r = await offGet(server, code);
    if (!found(r)) {
      console.log(`${code}: not found on staging – trying production once`);
      server = PRODUCTION;
      r = await offGet(server, code);
    }
    const isFound = found(r);
    const product = r.body?.['product'] as Record<string, unknown> | undefined;
    const name = isFound
      ? ((product?.['product_name_da'] || product?.['product_name'] || null) as string | null)
      : null;
    if (isFound && r.body) writeFileSync(file, `${JSON.stringify(trim(r.body), null, 2)}\n`);
    lookups.set(code, {
      server: isFound ? server : 'staging + produktion',
      found: isFound,
      name,
      existing: false,
    });
    writeFileSync(logFile, `${JSON.stringify(Object.fromEntries(lookups), null, 2)}\n`);
    console.log(
      `${code}: ${isFound ? `found on ${server}: ${name ?? '(uden navn)'}` : 'not found on staging or production'}`,
    );
  }

  const host = (s: string) => (s.startsWith('http') ? new URL(s).hostname : s);
  const rows = decoded.map((d) => {
    if (!d.code) return `| ${d.photo} | ikke aflæst | – | – | – |`;
    const l = lookups.get(d.code)!;
    return `| ${d.photo} | \`${d.code}\` | ${l.found ? 'fundet' : 'ikke fundet'} | ${l.name ?? '–'} | ${host(l.server)} |`;
  });
  const foundCount = ok.filter((d) => lookups.get(d.code!)?.found).length;
  const md = `# OFF-fixtures

Rigtige svar fra Open Food Facts (API v2, \`/api/v2/product/{kode}.json?fields=${OFF_PRODUCT_FIELDS.join(',')}\`), gemt som \`<stregkode>.json\`.
Kun de felter vi beder om; \`nutriments\` er skåret ned til de nøgler vi læser (${OFF_NUTRIMENT_KEYS.join(', ')}).
Automatiske tests bruger kun disse filer – de kalder aldrig OFF.

## Fra data/info-about-FCDB-and-OFF.md, afsnit 3

Lavet i hånden ud fra tabellen i afsnit 3 (kørsel mod produktion 26. nov. 2026) – ingen andre værdier.

| Stregkode | Resultat |
|---|---|
| \`4016241030603\` | Skyr Natur – Arla – 450 g |
| \`5701975303701\` | Bio-Skyr natur – Bio Skyr Thise von Senns – 400g |
| \`0000000000000\` | Ikke fundet (\`status: 0\`) |

## Fra Kristians billeder (pictures-and-voice/pictures-of-barcodes/)

Genereret af \`scripts/read-barcodes.ts\` den ${new Date().toISOString().slice(0, 10)}. Aflæst: ${ok.length} af ${photos.length} billeder; fundet i OFF: ${foundCount}.
Opslag først på staging (world.openfoodfacts.net); kun koder staging ikke kendte, er prøvet én gang på produktion (world.openfoodfacts.org). Kolonnen "Server" viser, hvor fixturen kommer fra.

| Billede | Stregkode | OFF | Produktnavn | Server |
|---|---|---|---|---|
${rows.join('\n')}
`;
  writeFileSync(join(OUT, 'INDEX.md'), md);
  console.log(`\nWrote ${OUT}/INDEX.md – found ${foundCount} of ${ok.length} decoded photos`);
}

await main();
