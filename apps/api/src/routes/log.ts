import { type Request, type RequestHandler, type Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import {
  AUDIO_MAX_BYTES,
  IMAGE_MAX_BYTES,
  LOG_UPLOAD_MAX_BYTES,
  ParseFormFields,
  ParseRequest,
  RefineRequest,
  type TranscribeResponse,
  apiError,
} from '@mundfuld/shared';
import { isDemoOf, userIdOf } from '../middleware/require-auth.js';
import { AUDIO_MIME, audioDurationSeconds, detectAudioKind } from '../services/audio.js';
import type { FoodParser } from '../services/claude.js';
import type { AppDb } from '../services/food-search.js';
import { IMAGE_MAX_DIMENSION, detectImageType, imageSize } from '../services/image.js';
import {
  type ImageInput,
  LogError,
  type LogInput,
  VOICE_MESSAGES,
  isAudioTooLong,
  parseLog,
  transcribeLog,
} from '../services/log-parse.js';
import type { AudioInput, Transcriber } from '../services/scribe.js';
import { userBetaFeatures, userHasBeta } from '../services/beta.js';
import { REFINE_FORBIDDEN, refineLog } from '../services/log-refine.js';

/** Burst limit on /api/log per user (SPEC.md 11); the daily limit is counted in the database. */
export const DEFAULT_LOG_PER_MINUTE = 10;

const FIELD_MESSAGES: Record<string, string> = {
  text: 'Skriv hvad du har spist (højst 1.000 tegn).',
  localTime: 'Ugyldigt tidspunkt.',
  meal: 'Ugyldigt måltid.',
  aiRequestId: 'Ugyldig optagelse. Optag igen.',
};
const REFINE_FIELD_MESSAGES: Record<string, string> = {
  correction: 'Skriv, hvad der skal rettes (højst 500 tegn).',
  items: 'Listen kunne ikke sendes. Prøv igen.',
  localTime: 'Ugyldigt tidspunkt.',
  meal: 'Ugyldigt måltid.',
  aiRequestId: 'Ugyldig optagelse. Optag igen.',
};
const GENERIC_INVALID = 'Tjek dine oplysninger – noget er ikke udfyldt korrekt.';

export const AUDIO_MESSAGES = {
  missing: 'Vi fik ingen optagelse. Prøv igen.',
  tooBig: 'Optagelsen er for stor (højst 4 MB). Prøv en kortere optagelse.',
  unsupported: 'Vi kan ikke læse den slags lydfil. Optag igen i appen.',
  badForm: 'Optagelsen kunne ikke sendes. Prøv igen.',
} as const;

export const IMAGE_MESSAGES = {
  tooBig: 'Billedet er for stort (højst 4 MB). Vælg et andet billede.',
  tooManyPixels: 'Billedet er for stort. Vælg et andet billede.',
  unsupported: 'Vi kan ikke læse den slags billede. Brug et JPEG-, PNG- eller WebP-billede.',
  together: 'Billedet og optagelsen er tilsammen for store. Optag en kortere kommentar.',
} as const;

/** The Danish message for the first failing field of a parse request. */
export function parseRequestErrorMessage(
  body: unknown,
  schema: typeof ParseRequest | typeof ParseFormFields = ParseRequest,
): string {
  // A missing or non-object body fails on `text` first – that's what the user has to fix.
  if (typeof body !== 'object' || body === null) return FIELD_MESSAGES['text'] as string;
  const result = schema.safeParse(body);
  if (result.success) return GENERIC_INVALID;
  const field = result.error.issues[0]?.path[0];
  return (typeof field === 'string' && FIELD_MESSAGES[field]) || GENERIC_INVALID;
}

/**
 * In-memory burst limiter keyed by the session's user id (requireAuth runs first). On Vercel the
 * memory is per instance, so this only dampens bursts; the real limit is the database reservation
 * in parseLog().
 */
export function perMinuteLimiter(limit: number): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (_req, res) => userIdOf(res.locals),
    handler: (_req, res) => {
      res
        .status(429)
        .json(
          apiError(
            'RATE_LIMITED',
            'Du har sendt mange forespørgsler på kort tid. Vent et minut, og prøv igen.',
          ),
        );
    },
  });
}

/**
 * Multipart files are kept in memory only (never written to disk or stored). 4 MB per file
 * (audio and image have the same limit) keeps a single file under Vercel's 4.5 MB body limit
 * (SPEC.md 9.5); image + audio together are checked against LOG_UPLOAD_MAX_BYTES.
 */
const multipart = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Math.max(AUDIO_MAX_BYTES, IMAGE_MAX_BYTES),
    files: 2,
    fields: 10,
    fieldSize: 16 * 1024,
  },
});
const transcribeUpload = multipart.single('audio');
const parseUpload = multipart.fields([
  { name: 'audio', maxCount: 1 },
  { name: 'image', maxCount: 1 },
]);

/** Runs multer and turns its errors into Danish API errors. Resolves false if it answered. */
function readMultipart(req: Request, res: Response, upload: RequestHandler): Promise<boolean> {
  return new Promise((resolve, reject) => {
    upload(req, res, (err: unknown) => {
      if (!err) return resolve(true);
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          const message = err.field === 'image' ? IMAGE_MESSAGES.tooBig : AUDIO_MESSAGES.tooBig;
          res.status(413).json(apiError('PAYLOAD_TOO_LARGE', message));
        } else {
          res.status(400).json(apiError('BAD_REQUEST', AUDIO_MESSAGES.badForm));
        }
        return resolve(false);
      }
      reject(err);
    });
  });
}

/**
 * Checks the uploaded audio by its magic bytes (not the client's MIME type) and, where the
 * container says so, its duration. Throws a LogError with a Danish message.
 */
export function checkAudio(file: { buffer: Buffer; size: number } | undefined): AudioInput {
  if (!file) throw new LogError(400, 'VALIDATION_FAILED', AUDIO_MESSAGES.missing);
  if (file.size === 0) throw new LogError(422, 'EMPTY_TRANSCRIPT', VOICE_MESSAGES.empty);
  const kind = detectAudioKind(file.buffer);
  if (!kind) throw new LogError(415, 'UNSUPPORTED_AUDIO', AUDIO_MESSAGES.unsupported);
  if (isAudioTooLong(audioDurationSeconds(file.buffer, kind))) {
    throw new LogError(413, 'AUDIO_TOO_LONG', VOICE_MESSAGES.tooLong);
  }
  const ext = kind === 'mp4' ? 'm4a' : kind === 'mpeg' ? 'mp3' : kind;
  return { buffer: file.buffer, mimeType: AUDIO_MIME[kind], filename: `optagelse.${ext}` };
}

/**
 * Checks the uploaded photo by its magic bytes (JPEG, PNG, WebP; the client's MIME type is
 * ignored) and its pixel size. Throws a LogError with a Danish message. Never stored.
 */
export function checkImage(file: UploadedFile): ImageInput {
  const mediaType = detectImageType(file.buffer);
  if (!mediaType) throw new LogError(415, 'UNSUPPORTED_IMAGE', IMAGE_MESSAGES.unsupported);
  if (file.size > IMAGE_MAX_BYTES) {
    throw new LogError(413, 'PAYLOAD_TOO_LARGE', IMAGE_MESSAGES.tooBig);
  }
  const size = imageSize(file.buffer, mediaType);
  if (size && (size.width === 0 || size.height === 0)) {
    throw new LogError(415, 'UNSUPPORTED_IMAGE', IMAGE_MESSAGES.unsupported);
  }
  if (size && (size.width > IMAGE_MAX_DIMENSION || size.height > IMAGE_MAX_DIMENSION)) {
    throw new LogError(413, 'PAYLOAD_TOO_LARGE', IMAGE_MESSAGES.tooManyPixels);
  }
  return { buffer: file.buffer, mediaType };
}

type UploadedFile = { buffer: Buffer; size: number };

/** The single file in a multer .fields() field, if any. */
function fileIn(req: Request, field: 'audio' | 'image'): UploadedFile | undefined {
  const files = req.files as Record<string, UploadedFile[] | undefined> | undefined;
  return files?.[field]?.[0];
}

function sendLogError(res: Response, err: unknown): void {
  if (err instanceof LogError) {
    res.status(err.status).json(apiError(err.code, err.message));
    return;
  }
  throw err;
}

/** Text fields of a multipart body; empty strings (FormData) count as missing. */
function formFields(body: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof body !== 'object' || body === null) return out;
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim() !== '') out[k] = v;
  }
  return out;
}

/**
 * Mounted behind requireAuth at /api/log.
 * - POST /transcribe (multipart `audio`) → { transcript, aiRequestId } (M5).
 * - POST /parse as JSON `{ text, meal?, localTime, aiRequestId? }` (M4; aiRequestId = M5 reuse of
 *   the /transcribe row), or multipart `image?`, `audio?`, `text?`, `meal?`, `localTime`
 *   (M5/M6: [transcribe +] parse in one row; image = photo, image + audio = photo + voice).
 */
export function logRouter(
  getDb: () => AppDb,
  getParser: () => FoodParser,
  getTranscriber: () => Transcriber,
  limits: { daily: number; demo?: number; perMinute?: number },
): Router {
  const router = Router();
  router.use(perMinuteLimiter(limits.perMinute ?? DEFAULT_LOG_PER_MINUTE));
  // Demo users (F12) get DEMO_AI_LIMIT instead of AI_DAILY_LIMIT.
  const deps = (res: Response) => ({
    db: getDb(),
    parser: getParser(),
    transcriber: getTranscriber(),
    dailyLimit: isDemoOf(res.locals) ? (limits.demo ?? limits.daily) : limits.daily,
  });

  router.post('/transcribe', async (req, res) => {
    if (!req.is('multipart/form-data')) {
      res.status(400).json(apiError('VALIDATION_FAILED', AUDIO_MESSAGES.missing));
      return;
    }
    if (!(await readMultipart(req, res, transcribeUpload))) return;
    try {
      const audio = checkAudio(req.file);
      const out: TranscribeResponse = await transcribeLog(deps(res), userIdOf(res.locals), audio);
      res.json(out);
    } catch (err) {
      sendLogError(res, err);
    }
  });

  router.post('/parse', async (req, res) => {
    let input: LogInput;
    if (req.is('multipart/form-data')) {
      if (!(await readMultipart(req, res, parseUpload))) return;
      const fields = formFields(req.body);
      const audioFile = fileIn(req, 'audio');
      const imageFile = fileIn(req, 'image');
      const parsed = ParseFormFields.safeParse(fields);
      if (!parsed.success) {
        res
          .status(400)
          .json(apiError('VALIDATION_FAILED', parseRequestErrorMessage(fields, ParseFormFields)));
        return;
      }
      if (!audioFile && !imageFile && !parsed.data.text) {
        res.status(400).json(apiError('VALIDATION_FAILED', FIELD_MESSAGES['text'] as string));
        return;
      }
      try {
        const image = imageFile ? checkImage(imageFile) : undefined;
        const audio = audioFile ? checkAudio(audioFile) : undefined;
        if (imageFile && audioFile && imageFile.size + audioFile.size > LOG_UPLOAD_MAX_BYTES) {
          throw new LogError(413, 'PAYLOAD_TOO_LARGE', IMAGE_MESSAGES.together);
        }
        const { canteen, ...fields } = parsed.data;
        input = {
          ...fields,
          ...(audio ? { audio } : {}),
          ...(image ? { image } : {}),
          ...(canteen === 'true' && image ? { canteen: true } : {}),
        };
      } catch (err) {
        sendLogError(res, err);
        return;
      }
    } else {
      const parsed = ParseRequest.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json(apiError('VALIDATION_FAILED', parseRequestErrorMessage(req.body)));
        return;
      }
      input = parsed.data;
    }
    try {
      const d = deps(res);
      const userId = userIdOf(res.locals);
      // Beta "multiMeal": time words move items to other days/meals only with the switch on.
      const beta = await userBetaFeatures(d.db, userId);
      if (beta.includes('multiMeal')) input = { ...input, multiMeal: true };
      // Beta "canteen": the photo tabs' "Kantine/buffet" toggle only counts with the switch on.
      if (input.canteen && !beta.includes('canteen')) input = { ...input, canteen: false };
      res.json(await parseLog(d, userId, input));
    } catch (err) {
      sendLogError(res, err);
    }
  });

  /**
   * Beta "refine" (TODO 8.2): JSON `{ items, correction, localTime, meal?, aiRequestId? }` →
   * RefineResult (an edit list). Counts as one AI request; a spoken correction reuses its
   * /transcribe row. 403 when the beta switch is off.
   */
  router.post('/refine', async (req, res) => {
    const parsed = RefineRequest.safeParse(req.body);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      const message =
        (typeof field === 'string' && REFINE_FIELD_MESSAGES[field]) || GENERIC_INVALID;
      res.status(400).json(apiError('VALIDATION_FAILED', message));
      return;
    }
    const d = deps(res);
    const userId = userIdOf(res.locals);
    if (!(await userHasBeta(d.db, userId, 'refine'))) {
      res.status(403).json(apiError('FORBIDDEN', REFINE_FORBIDDEN));
      return;
    }
    try {
      res.json(await refineLog(d, userId, parsed.data));
    } catch (err) {
      sendLogError(res, err);
    }
  });

  return router;
}
