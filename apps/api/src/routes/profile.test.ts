import type { Express } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorBody, ProfileResponse } from '@mundfuld/shared';
import { createTestApp, signUp } from '../../test/test-app.js';

let app: Express;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ app, close } = await createTestApp());
}, 60_000);
afterAll(() => close());

const profileOf = (body: unknown) => ProfileResponse.parse(body).profile;

describe('/api/profile', () => {
  it('is null before onboarding', async () => {
    const { agent } = await signUp(app);
    expect(profileOf((await agent.get('/api/profile')).body)).toBeNull();
  });

  it('saves optional targets', async () => {
    const { agent } = await signUp(app);
    const res = await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: 150 });
    expect(res.status).toBe(200);
    expect(profileOf(res.body)).toEqual({
      kcalTarget: 2000,
      proteinGTarget: 150,
      autoSendTranscript: false,
      betaFeatures: [],
    });
  });

  it('skipping onboarding stores a profile without targets', async () => {
    const { agent } = await signUp(app);
    await agent.put('/api/profile').send({ kcalTarget: null, proteinGTarget: null });
    expect(profileOf((await agent.get('/api/profile')).body)).toMatchObject({
      kcalTarget: null,
      proteinGTarget: null,
    });
  });

  it('updates targets and keeps users apart', async () => {
    const a = await signUp(app);
    const b = await signUp(app);
    await a.agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: null });
    await a.agent.put('/api/profile').send({ kcalTarget: 2200, proteinGTarget: 120 });
    expect(profileOf((await a.agent.get('/api/profile')).body)?.kcalTarget).toBe(2200);
    expect(profileOf((await b.agent.get('/api/profile')).body)).toBeNull();
  });

  it.each([
    ['a kcal target below 1200', { kcalTarget: 900, proteinGTarget: null }],
    ['600 kcal (TODO 1)', { kcalTarget: 600, proteinGTarget: null }],
    ['1199 kcal', { kcalTarget: 1199, proteinGTarget: null }],
    ['a kcal target above 6000', { kcalTarget: 7000, proteinGTarget: null }],
    ['a missing field', { kcalTarget: 2000 }],
    ['text', { kcalTarget: 'masser', proteinGTarget: null }],
  ])('rejects %s with a Danish message', async (_label, body) => {
    const { agent } = await signUp(app);
    const res = await agent.put('/api/profile').send(body);
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(res.body).error.message).toMatch(/1\.200/);
  });
});
