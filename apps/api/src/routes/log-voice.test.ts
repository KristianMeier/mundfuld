import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { ApiErrorBody, ParseResult, TranscribeResponse } from '@mundfuld/shared';
import { aiRequests } from '../db/schema.js';
import { fakeMp4, fakeWav, fakeWebm } from '../../test/audio.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import type { FoodParser, ParseCallResult, ParseMessageInput } from '../services/claude.js';
import type { AppDb } from '../services/food-search.js';
import {
  type AudioInput,
  ScribeError,
  type Transcriber,
  type TranscriptionResult,
} from '../services/scribe.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;

/** Fake Claude and fake Scribe: never call the real APIs. */
const parseCalls: ParseMessageInput[] = [];
const parser: FoodParser = {
  model: 'fake-claude',
  parse: (input) => {
    parseCalls.push(input);
    return Promise.resolve<ParseCallResult>({
      output: {
        items: [
          { name_da: 'rugbrød', unit: 'skive', unit_count: 2, grams: 90, confidence: 'high' },
        ],
      },
      model: 'fake-claude',
      inputTokens: 150,
      outputTokens: 30,
    });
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

const LIMIT = 3;
const localTime = '2026-11-26T12:40';

beforeAll(async () => {
  ({ app, db, close } = await createTestApp({ parser, transcriber, aiDailyLimit: LIMIT }));
}, 60_000);
afterAll(() => close());
beforeEach(() => {
  parseCalls.length = 0;
  heard.length = 0;
  scribeAnswer = () =>
    Promise.resolve({ text: 'to skiver rugbrød', seconds: 4.2, model: 'fake-scribe' });
});

async function newUser() {
  const { agent, res } = await signUp(app);
  return { agent, userId: (res.body as { user: { id: string } }).user.id };
}

const rowsOf = (userId: string) =>
  db.select().from(aiRequests).where(eq(aiRequests.userId, userId));

const errorOf = (body: unknown) => ApiErrorBody.parse(body).error;

describe('POST /api/log/transcribe', () => {
  it('requires a session', async () => {
    const res = await request(app)
      .post('/api/log/transcribe')
      .attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(401);
  });

  it('returns the transcript and stores one transcribed row (no audio)', async () => {
    const { agent, userId } = await newUser();
    const res = await agent.post('/api/log/transcribe').attach('audio', fakeWebm(), {
      filename: 'optagelse.webm',
      contentType: 'audio/webm;codecs=opus',
    });
    expect(res.status).toBe(200);
    const out = TranscribeResponse.parse(res.body);
    expect(out.transcript).toBe('to skiver rugbrød');
    expect(heard[0]?.mimeType).toBe('audio/webm');
    expect(parseCalls).toHaveLength(0);

    const [row] = await rowsOf(userId);
    expect(row).toMatchObject({
      id: out.aiRequestId,
      status: 'transcribed',
      inputModes: ['voice'],
      transcript: 'to skiver rugbrød',
      scribeSeconds: 4.2,
      model: 'fake-scribe',
    });
  });

  it('checks the file type by magic bytes, not the MIME type', async () => {
    const { agent, userId } = await newUser();
    const res = await agent
      .post('/api/log/transcribe')
      .attach('audio', Buffer.from('%PDF-1.7 definitely not audio'), {
        filename: 'x.webm',
        contentType: 'audio/webm',
      });
    expect(res.status).toBe(415);
    expect(errorOf(res.body)).toEqual({
      code: 'UNSUPPORTED_AUDIO',
      message: 'Vi kan ikke læse den slags lydfil. Optag igen i appen.',
    });
    expect(heard).toHaveLength(0);
    expect(await rowsOf(userId)).toHaveLength(0);
  });

  it('accepts mp4 (Safari) and wav, and sends the detected type on', async () => {
    const { agent } = await newUser();
    for (const [buf, mime] of [
      [fakeMp4(10), 'audio/mp4'],
      [fakeWav(2), 'audio/wav'],
    ] as const) {
      const res = await agent
        .post('/api/log/transcribe')
        .attach('audio', buf, { filename: 'a', contentType: 'application/octet-stream' });
      expect(res.status).toBe(200);
      expect(heard.at(-1)?.mimeType).toBe(mime);
    }
  });

  it('rejects files over 4 MB before Scribe', async () => {
    const { agent, userId } = await newUser();
    const res = await agent
      .post('/api/log/transcribe')
      .attach('audio', fakeWebm(4 * 1024 * 1024 + 1), 'big.webm');
    expect(res.status).toBe(413);
    expect(errorOf(res.body).code).toBe('PAYLOAD_TOO_LARGE');
    expect(heard).toHaveLength(0);
    expect(await rowsOf(userId)).toHaveLength(0);
  });

  it('rejects audio over 60 s – from the header before Scribe, or from Scribe after', async () => {
    const { agent, userId } = await newUser();
    const res = await agent.post('/api/log/transcribe').attach('audio', fakeMp4(75), 'long.m4a');
    expect(res.status).toBe(413);
    expect(errorOf(res.body)).toEqual({
      code: 'AUDIO_TOO_LONG',
      message: 'Optagelsen er for lang. Du kan højst tale i 60 sekunder.',
    });
    expect(heard).toHaveLength(0);

    // webm has no duration up front: Scribe's audio_duration_secs decides.
    scribeAnswer = () =>
      Promise.resolve({ text: 'en lang tale', seconds: 95, model: 'fake-scribe' });
    const res2 = await agent.post('/api/log/transcribe').attach('audio', fakeWebm(), 'long.webm');
    expect(res2.status).toBe(413);
    expect(errorOf(res2.body).code).toBe('AUDIO_TOO_LONG');
    const rows = await rowsOf(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'error', errorCode: 'AUDIO_TOO_LONG' });
  });

  it('needs a multipart audio field', async () => {
    const { agent } = await newUser();
    const json = await agent.post('/api/log/transcribe').send({ audio: 'x' });
    expect(json.status).toBe(400);
    const none = await agent.post('/api/log/transcribe').field('text', 'hej');
    expect(none.status).toBe(400);
    expect(errorOf(none.body).message).toBe('Vi fik ingen optagelse. Prøv igen.');
    const wrongField = await agent.post('/api/log/transcribe').attach('file', fakeWebm(), 'a.webm');
    expect(wrongField.status).toBe(400);
  });

  it('empty transcript → 422 EMPTY_TRANSCRIPT with the Danish message; row marked error', async () => {
    const { agent, userId } = await newUser();
    scribeAnswer = () => Promise.reject(new ScribeError('EMPTY_TRANSCRIPT', 'empty', 1.5));
    const res = await agent.post('/api/log/transcribe').attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(422);
    expect(errorOf(res.body)).toEqual({
      code: 'EMPTY_TRANSCRIPT',
      message: 'Vi hørte ikke noget – prøv igen tættere på mikrofonen.',
    });
    const [row] = await rowsOf(userId);
    expect(row).toMatchObject({
      status: 'error',
      errorCode: 'EMPTY_TRANSCRIPT',
      scribeSeconds: 1.5,
    });
  });

  it('Scribe timeout → 504 AI_TIMEOUT', async () => {
    const { agent } = await newUser();
    scribeAnswer = () => Promise.reject(new ScribeError('AI_TIMEOUT', 'timeout'));
    const res = await agent.post('/api/log/transcribe').attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(504);
    expect(errorOf(res.body).code).toBe('AI_TIMEOUT');
  });

  it('counts towards the daily AI limit', async () => {
    const { agent } = await newUser();
    for (let i = 0; i < LIMIT; i++) {
      const ok = await agent.post('/api/log/transcribe').attach('audio', fakeWebm(), 'a.webm');
      expect(ok.status).toBe(200);
    }
    const res = await agent.post('/api/log/transcribe').attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(429);
    expect(heard).toHaveLength(LIMIT);
  });
});

describe('voice parse: /transcribe then /parse with aiRequestId', () => {
  async function transcribe(agent: ReturnType<typeof request.agent>) {
    const res = await agent.post('/api/log/transcribe').attach('audio', fakeWebm(), 'a.webm');
    return TranscribeResponse.parse(res.body);
  }

  it('reuses the row: one voice logging = ONE ai_requests row, with tokens and scribe seconds', async () => {
    const { agent, userId } = await newUser();
    const t = await transcribe(agent);
    const res = await agent.post('/api/log/parse').send({
      text: 'to skiver rugbrød med smør',
      localTime,
      aiRequestId: t.aiRequestId,
    });
    expect(res.status).toBe(200);
    const result = ParseResult.parse(res.body);
    expect(result.aiRequestId).toBe(t.aiRequestId);
    expect(result.transcript).toBe('to skiver rugbrød med smør');
    expect(parseCalls[0]).toMatchObject({ type: 'voice', text: 'to skiver rugbrød med smør' });

    const rows = await rowsOf(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: 'ok',
      inputModes: ['voice'],
      transcript: 'to skiver rugbrød med smør', // the edited text
      scribeSeconds: 4.2,
      model: 'fake-claude',
      inputTokens: 150,
      outputTokens: 30,
    });
  });

  it('voice loggings up to the limit all succeed (each counts once)', async () => {
    const { agent, userId } = await newUser();
    for (let i = 0; i < LIMIT; i++) {
      const t = await transcribe(agent);
      const res = await agent
        .post('/api/log/parse')
        .send({ text: t.transcript, localTime, aiRequestId: t.aiRequestId });
      expect(res.status).toBe(200);
    }
    expect(await rowsOf(userId)).toHaveLength(LIMIT);
  });

  it('the same aiRequestId cannot be parsed twice', async () => {
    const { agent } = await newUser();
    const t = await transcribe(agent);
    const send = () =>
      agent
        .post('/api/log/parse')
        .send({ text: 'rugbrød og smør', localTime, aiRequestId: t.aiRequestId });
    expect((await send()).status).toBe(200);
    const again = await send();
    expect(again.status).toBe(409);
    expect(errorOf(again.body).code).toBe('ALREADY_PARSED');
    expect(parseCalls).toHaveLength(1);
  });

  it("another user's aiRequestId → 404, and the row is untouched", async () => {
    const owner = await newUser();
    const t = await transcribe(owner.agent);
    const other = await newUser();
    const res = await other.agent
      .post('/api/log/parse')
      .send({ text: 'rugbrød og smør', localTime, aiRequestId: t.aiRequestId });
    expect(res.status).toBe(404);
    expect(errorOf(res.body).code).toBe('NOT_FOUND');
    expect(parseCalls).toHaveLength(0);
    expect(await rowsOf(other.userId)).toHaveLength(0);
    const [row] = await rowsOf(owner.userId);
    expect(row?.status).toBe('transcribed');
  });

  it('an old transcript (> 30 min) → 409 TRANSCRIPT_EXPIRED', async () => {
    const { agent } = await newUser();
    const t = await transcribe(agent);
    await db.execute(
      sql`update ai_requests set created_at = now() - interval '31 minutes' where id = ${t.aiRequestId}`,
    );
    const res = await agent
      .post('/api/log/parse')
      .send({ text: 'rugbrød og smør', localTime, aiRequestId: t.aiRequestId });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('TRANSCRIPT_EXPIRED');
  });

  it('a text parse row cannot be reused as a voice row', async () => {
    const { agent } = await newUser();
    const first = ParseResult.parse(
      (await agent.post('/api/log/parse').send({ text: 'rugbrød', localTime })).body,
    );
    const res = await agent
      .post('/api/log/parse')
      .send({ text: 'rugbrød', localTime, aiRequestId: first.aiRequestId });
    expect(res.status).toBe(409);
  });

  it('validates aiRequestId as a uuid', async () => {
    const { agent } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .send({ text: 'rugbrød', localTime, aiRequestId: 'not-a-uuid' });
    expect(res.status).toBe(400);
    expect(errorOf(res.body).message).toBe('Ugyldig optagelse. Optag igen.');
  });
});

describe('multipart POST /api/log/parse', () => {
  it('audio → transcribe + parse in one row (input_modes {voice})', async () => {
    const { agent, userId } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('meal', 'lunch')
      .attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(200);
    const result = ParseResult.parse(res.body);
    expect(result.transcript).toBe('to skiver rugbrød');
    expect(result.items[0]?.match?.name).toBe('Rugbrød, fuldkorn, industrifremstillet');
    expect(parseCalls[0]).toMatchObject({ type: 'voice', meal: 'lunch', mealChosenByUser: true });

    const rows = await rowsOf(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: result.aiRequestId,
      status: 'ok',
      inputModes: ['voice'],
      transcript: 'to skiver rugbrød',
      scribeSeconds: 4.2,
      inputTokens: 150,
    });
  });

  it('audio + text: the text is added after the transcript', async () => {
    const { agent } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('text', 'og en kop kaffe')
      .attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(200);
    expect(parseCalls[0]?.text).toBe('to skiver rugbrød\nog en kop kaffe');
  });

  it('text only as multipart works like JSON text', async () => {
    const { agent, userId } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('text', 'rugbrød');
    expect(res.status).toBe(200);
    expect(parseCalls[0]?.type).toBe('text');
    expect((await rowsOf(userId))[0]?.inputModes).toEqual(['text']);
  });

  it('validates fields before reserving or calling anything', async () => {
    const { agent, userId } = await newUser();
    const noInput = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('text', '');
    expect(noInput.status).toBe(400);
    expect(errorOf(noInput.body).message).toBe('Skriv hvad du har spist (højst 1.000 tegn).');
    const badTime = await agent
      .post('/api/log/parse')
      .field('localTime', 'nu')
      .attach('audio', fakeWebm(), 'a.webm');
    expect(badTime.status).toBe(400);
    expect(errorOf(badTime.body).message).toBe('Ugyldigt tidspunkt.');
    const badAudio = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('audio', Buffer.from('not audio, just text bytes'), 'a.webm');
    expect(badAudio.status).toBe(415);
    expect(heard).toHaveLength(0);
    expect(parseCalls).toHaveLength(0);
    expect(await rowsOf(userId)).toHaveLength(0);
  });

  it('empty transcript stops before Claude', async () => {
    const { agent, userId } = await newUser();
    scribeAnswer = () => Promise.reject(new ScribeError('EMPTY_TRANSCRIPT', 'empty', 0.8));
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(422);
    expect(errorOf(res.body).code).toBe('EMPTY_TRANSCRIPT');
    expect(parseCalls).toHaveLength(0);
    expect((await rowsOf(userId))[0]).toMatchObject({
      status: 'error',
      errorCode: 'EMPTY_TRANSCRIPT',
    });
  });

  it('Scribe timeout → 504 AI_TIMEOUT, no Claude call', async () => {
    const { agent } = await newUser();
    scribeAnswer = () => Promise.reject(new ScribeError('AI_TIMEOUT', 'timeout'));
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .attach('audio', fakeWebm(), 'a.webm');
    expect(res.status).toBe(504);
    expect(errorOf(res.body).code).toBe('AI_TIMEOUT');
    expect(parseCalls).toHaveLength(0);
  });

  it('the JSON text path still works', async () => {
    const { agent } = await newUser();
    const res = await agent.post('/api/log/parse').send({ text: 'rugbrød', localTime });
    expect(res.status).toBe(200);
    expect(ParseResult.parse(res.body).transcript).toBeUndefined();
  });
});
