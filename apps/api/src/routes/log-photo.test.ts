import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ApiErrorBody, LOG_UPLOAD_MAX_BYTES, ParseResult } from '@mundfuld/shared';
import { aiRequests } from '../db/schema.js';
import { fakeWebm } from '../../test/audio.js';
import { fakeJpeg, fakePng, fakeWebp } from '../../test/images.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import {
  AiError,
  type FoodParser,
  type ParseCallResult,
  type ParseMessageInput,
} from '../services/claude.js';
import type { AppDb } from '../services/food-search.js';
import {
  type AudioInput,
  ScribeError,
  type Transcriber,
  type TranscriptionResult,
} from '../services/scribe.js';

/** M6: photo and photo + voice through multipart POST /api/log/parse. Claude/Scribe are fakes. */

let app: Express;
let db: AppDb;
let close: () => Promise<void>;

const parseCalls: ParseMessageInput[] = [];
let claudeAnswer: () => Promise<ParseCallResult>;
const parser: FoodParser = {
  model: 'fake-claude',
  parse: (input) => {
    parseCalls.push(input);
    return claudeAnswer();
  },
};
const heard: AudioInput[] = [];
let scribeAnswer: () => Promise<TranscriptionResult>;
const transcriber: Transcriber = {
  model: 'fake-scribe',
  transcribe: (audio) => {
    heard.push(audio);
    return scribeAnswer();
  },
};

const localTime = '2026-11-26T18:30';

beforeAll(async () => {
  ({ app, db, close } = await createTestApp({ parser, transcriber, aiDailyLimit: 5 }));
}, 60_000);
afterAll(() => close());
beforeEach(() => {
  parseCalls.length = 0;
  heard.length = 0;
  claudeAnswer = () =>
    Promise.resolve({
      output: {
        items: [{ name_da: 'rugbrød', grams: 90, confidence: 'medium' }],
        note: 'Mængden er skønnet ud fra billedet.',
      },
      model: 'fake-claude',
      inputTokens: 1800,
      outputTokens: 40,
    });
  scribeAnswer = () =>
    Promise.resolve({ text: 'jeg spiste kun halvdelen', seconds: 3.1, model: 'fake-scribe' });
});

async function newUser() {
  const { agent, res } = await signUp(app);
  return { agent, userId: (res.body as { user: { id: string } }).user.id };
}
const rowsOf = (userId: string) =>
  db.select().from(aiRequests).where(eq(aiRequests.userId, userId));
const errorOf = (body: unknown) => ApiErrorBody.parse(body).error;

describe('photo (input_modes {photo})', () => {
  it('requires a session', async () => {
    const res = await request(app)
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', fakeJpeg(), 'b.jpg');
    expect(res.status).toBe(401);
  });

  it('sends the image to Claude as base64 and stores one row without a transcript', async () => {
    const { agent, userId } = await newUser();
    const jpeg = fakeJpeg(1568, 1176);
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', jpeg, { filename: 'billede.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(200);
    const result = ParseResult.parse(res.body);
    expect(result.items[0]?.match?.name).toBe('Rugbrød, fuldkorn, industrifremstillet');
    expect(result.transcript).toBeUndefined();
    expect(result.note).toBe('Mængden er skønnet ud fra billedet.');

    expect(heard).toHaveLength(0);
    expect(parseCalls).toHaveLength(1);
    expect(parseCalls[0]).toMatchObject({
      type: 'photo',
      text: '',
      image: { mediaType: 'image/jpeg', base64: jpeg.toString('base64') },
      meal: 'dinner',
      mealChosenByUser: false,
    });

    const rows = await rowsOf(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: result.aiRequestId,
      status: 'ok',
      inputModes: ['photo'],
      transcript: null,
      scribeSeconds: null,
      model: 'fake-claude',
      inputTokens: 1800,
    });
  });

  it('detects PNG and WebP by magic bytes, whatever the client says', async () => {
    const { agent } = await newUser();
    for (const [buf, type] of [
      [fakePng(), 'image/png'],
      [fakeWebp(), 'image/webp'],
    ] as const) {
      const res = await agent
        .post('/api/log/parse')
        .field('localTime', localTime)
        .attach('image', buf, { filename: 'x.jpg', contentType: 'image/jpeg' });
      expect(res.status).toBe(200);
      expect(parseCalls.at(-1)?.image?.mediaType).toBe(type);
    }
  });

  it('rejects other file types with a Danish UNSUPPORTED_IMAGE, before reserving', async () => {
    const { agent, userId } = await newUser();
    for (const buf of [
      Buffer.from('GIF89a……… not supported here'),
      Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic', 'latin1'),
    ]) {
      const res = await agent
        .post('/api/log/parse')
        .field('localTime', localTime)
        .attach('image', buf, { filename: 'b.jpg', contentType: 'image/jpeg' });
      expect(res.status).toBe(415);
      expect(errorOf(res.body)).toEqual({
        code: 'UNSUPPORTED_IMAGE',
        message: 'Vi kan ikke læse den slags billede. Brug et JPEG-, PNG- eller WebP-billede.',
      });
    }
    expect(parseCalls).toHaveLength(0);
    expect(await rowsOf(userId)).toHaveLength(0);
  });

  it('rejects images over 4 MB (413, Danish) and over 8000 px', async () => {
    const { agent, userId } = await newUser();
    const big = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', fakeJpeg(1568, 1176, 4 * 1024 * 1024 + 1), 'big.jpg');
    expect(big.status).toBe(413);
    expect(errorOf(big.body)).toEqual({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Billedet er for stort (højst 4 MB). Vælg et andet billede.',
    });
    const huge = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', fakePng(9000, 3000), 'huge.png');
    expect(huge.status).toBe(413);
    expect(parseCalls).toHaveLength(0);
    expect(await rowsOf(userId)).toHaveLength(0);
  });

  it('no food on the photo → 200 with a photo wording', async () => {
    const { agent } = await newUser();
    claudeAnswer = () =>
      Promise.resolve({
        output: { items: [] },
        model: 'fake-claude',
        inputTokens: 1,
        outputTokens: 1,
      });
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', fakeJpeg(), 'b.jpg');
    expect(res.status).toBe(200);
    expect(ParseResult.parse(res.body).noFoodReason).toBe(
      'Vi kunne ikke finde noget mad på billedet.',
    );
  });

  it('Claude failures get a photo wording and mark the row as error', async () => {
    const { agent, userId } = await newUser();
    claudeAnswer = () => Promise.reject(new AiError('AI_TIMEOUT', 'timeout'));
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', fakeJpeg(), 'b.jpg');
    expect(res.status).toBe(504);
    expect(errorOf(res.body)).toEqual({
      code: 'AI_TIMEOUT',
      message: 'Det tog for lang tid at kigge på billedet. Prøv igen.',
    });
    expect((await rowsOf(userId))[0]).toMatchObject({ status: 'error', errorCode: 'AI_TIMEOUT' });
  });
});

describe('photo + voice (input_modes {photo,voice})', () => {
  it('transcribes, then ONE Claude call with image + transcript, in ONE row', async () => {
    const { agent, userId } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('meal', 'dinner')
      .attach('image', fakeJpeg(), 'b.jpg')
      .attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(200);
    const result = ParseResult.parse(res.body);
    expect(result.transcript).toBe('jeg spiste kun halvdelen');

    expect(heard).toHaveLength(1);
    expect(parseCalls).toHaveLength(1);
    expect(parseCalls[0]).toMatchObject({
      type: 'photo_voice',
      text: 'jeg spiste kun halvdelen',
      image: { mediaType: 'image/jpeg' },
      mealChosenByUser: true,
    });
    const rows = await rowsOf(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: result.aiRequestId,
      status: 'ok',
      inputModes: ['photo', 'voice'],
      transcript: 'jeg spiste kun halvdelen',
      scribeSeconds: 3.1,
      model: 'fake-claude',
    });
  });

  it('a photo with typed text is billede+tale for Claude and {photo,text} in the row', async () => {
    const { agent, userId } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('text', 'det er havremælk')
      .attach('image', fakeJpeg(), 'b.jpg');
    expect(res.status).toBe(200);
    expect(parseCalls[0]).toMatchObject({ type: 'photo_voice', text: 'det er havremælk' });
    expect((await rowsOf(userId))[0]).toMatchObject({
      inputModes: ['photo', 'text'],
      transcript: 'det er havremælk',
    });
  });

  it('an empty recording stops before Claude (the photo can be sent again)', async () => {
    const { agent, userId } = await newUser();
    scribeAnswer = () => Promise.reject(new ScribeError('EMPTY_TRANSCRIPT', 'empty', 0.5));
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', fakeJpeg(), 'b.jpg')
      .attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(422);
    expect(errorOf(res.body).code).toBe('EMPTY_TRANSCRIPT');
    expect(parseCalls).toHaveLength(0);
    expect((await rowsOf(userId))[0]).toMatchObject({
      status: 'error',
      inputModes: ['photo', 'voice'],
    });
  });

  it('image + audio together must stay under the request limit', async () => {
    const { agent, userId } = await newUser();
    const half = Math.ceil(LOG_UPLOAD_MAX_BYTES / 2) + 10;
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', fakeJpeg(1568, 1176, half), 'b.jpg')
      .attach('audio', fakeWebm(half), 'a.webm');
    expect(res.status).toBe(413);
    expect(errorOf(res.body).message).toBe(
      'Billedet og optagelsen er tilsammen for store. Optag en kortere kommentar.',
    );
    expect(heard).toHaveLength(0);
    expect(await rowsOf(userId)).toHaveLength(0);
  });

  it('a bad image is reported even when the audio is fine; nothing is called', async () => {
    const { agent } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('image', Buffer.from('%PDF-1.7 definitely not a photo'), 'b.jpg')
      .attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(415);
    expect(errorOf(res.body).code).toBe('UNSUPPORTED_IMAGE');
    expect(heard).toHaveLength(0);
  });

  it('entries from a photo review are saved with logSource photo_voice', async () => {
    const { agent } = await newUser();
    const parsed = ParseResult.parse(
      (
        await agent
          .post('/api/log/parse')
          .field('localTime', localTime)
          .attach('image', fakeJpeg(), 'b.jpg')
          .attach('audio', fakeWebm(), 'a.webm')
      ).body,
    );
    const foodId = parsed.items[0]?.match?.foodId as string;
    const save = await agent.post('/api/diary/entries').send({
      date: '2026-11-26',
      meal: 'dinner',
      aiRequestId: parsed.aiRequestId,
      items: [{ foodId, grams: 45, logSource: 'photo_voice' }],
    });
    expect(save.status).toBe(201);
    expect(JSON.stringify(save.body)).toContain('"logSource":"photo_voice"');
  });
});
