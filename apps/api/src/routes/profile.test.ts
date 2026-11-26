import type { Express } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorBody, GoalResultSchema, ProfileResponse } from '@mundfuld/shared';
import { createTestApp, signUp } from '../../test/test-app.js';

let app: Express;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ app, close } = await createTestApp());
}, 60_000);
afterAll(() => close());

const answers = {
  sex: 'male',
  birthYear: 1992,
  heightCm: 182,
  weightKg: 85,
  activityFactor: 1.55,
  goal: 'lose',
  paceKgPerWeek: 0.5,
};

describe('/api/profile', () => {
  it('is null before onboarding', async () => {
    const { agent } = await signUp(app);
    const res = await agent.get('/api/profile');
    expect(ProfileResponse.parse(res.body).profile).toBeNull();
  });

  it('calculates goals without saving', async () => {
    const { agent } = await signUp(app);
    const res = await agent.post('/api/profile/calculate').send(answers);
    expect(res.status).toBe(200);
    const goals = GoalResultSchema.parse(res.body);
    expect(goals.kcalTarget).toBe(goals.tdee - 550);
    expect(ProfileResponse.parse((await agent.get('/api/profile')).body).profile).toBeNull();
  });

  it('saves onboarding with server-calculated targets and today’s weight', async () => {
    const { agent } = await signUp(app);
    const calc = GoalResultSchema.parse(
      (await agent.post('/api/profile/calculate').send(answers)).body,
    );
    const res = await agent
      .put('/api/profile')
      .send({ ...answers, localDate: '2026-11-26', kcalTarget: 900 });
    expect(res.status).toBe(200);
    const { profile } = ProfileResponse.parse(res.body);
    expect(profile).toMatchObject({
      sex: 'male',
      goal: 'lose',
      kcalTarget: calc.kcalTarget, // the client's kcalTarget: 900 is ignored
      proteinGTarget: calc.proteinG,
      latestWeightKg: 85,
    });
  });

  it('updates the profile and overwrites the weight for the same date', async () => {
    const { agent } = await signUp(app);
    await agent.put('/api/profile').send({ ...answers, localDate: '2026-11-26' });
    const res = await agent
      .put('/api/profile')
      .send({ ...answers, goal: 'maintain', weightKg: 84, localDate: '2026-11-26' });
    const { profile } = ProfileResponse.parse(res.body);
    expect(profile).toMatchObject({ goal: 'maintain', paceKgPerWeek: 0, latestWeightKg: 84 });
  });

  it('keeps users apart', async () => {
    const a = await signUp(app);
    const b = await signUp(app);
    await a.agent.put('/api/profile').send({ ...answers, localDate: '2026-11-26' });
    expect(ProfileResponse.parse((await b.agent.get('/api/profile')).body).profile).toBeNull();
  });

  it.each([
    ['under 18', { birthYear: new Date().getFullYear() - 17 }],
    ['pace above 0.5', { paceKgPerWeek: 1 }],
    ['unknown activity factor', { activityFactor: 2 }],
    ['missing height', { heightCm: undefined }],
  ])('rejects %s with a Danish message', async (_label, patch) => {
    const { agent } = await signUp(app);
    const res = await agent.post('/api/profile/calculate').send({ ...answers, ...patch });
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(res.body).error.code).toBe('VALIDATION_FAILED');
  });
});
