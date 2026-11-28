import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ActivitiesDay, AddActivitiesResponse, ApiErrorBody } from '@mundfuld/shared';
import { createTestApp, signUp } from '../../test/test-app.js';

let app: Express;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ app, close } = await createTestApp());
}, 60_000);
afterAll(() => close());

const run = {
  date: '2026-11-22',
  startedAt: '2026-11-22T07:30:00.000Z',
  sport: 'running',
  durationS: 2712,
  kcal: 512,
};
const swim = {
  date: '2026-11-22',
  startedAt: '2026-11-22T17:00:00.000Z',
  sport: 'swimming',
  durationS: 1500,
  kcal: null,
};

/** A user with the "garmin" beta feature switched on. */
async function garminUser() {
  const { agent } = await signUp(app);
  expect((await agent.patch('/api/profile').send({ betaFeatures: ['garmin'] })).status).toBe(200);
  return agent;
}

const day = async (agent: ReturnType<typeof request.agent>, date: string) =>
  ActivitiesDay.parse((await agent.get('/api/activities').query({ date })).body);

describe('/api/activities', () => {
  it.each([
    ['get', '/api/activities?date=2026-11-22'],
    ['post', '/api/activities'],
    ['delete', '/api/activities/00000000-0000-4000-8000-000000000000'],
  ] as const)('%s %s returns 401 without a session', async (method, path) => {
    expect(
      (
        await request(app)
          [method](path)
          .send({ activities: [run] })
      ).status,
    ).toBe(401);
  });

  it('adds activities and lists them per date with the burned kcal', async () => {
    const agent = await garminUser();
    const res = await agent.post('/api/activities').send({ activities: [swim, run] });
    expect(res.status).toBe(201);
    const body = AddActivitiesResponse.parse(res.body);
    expect(body.duplicates).toBe(0);
    expect(body.added.map((a) => a.sport)).toEqual(['running', 'swimming']);
    expect(body.added[0]).toMatchObject({ ...run, source: 'fit' });

    const list = await day(agent, '2026-11-22');
    expect(list.activities.map((a) => a.sport)).toEqual(['running', 'swimming']);
    expect(list.burnedKcal).toBe(512); // the swim has no kcal in the file: adds nothing
    expect((await day(agent, '2026-11-23')).activities).toEqual([]);
  });

  it('never adds the same activity twice (same start time = same file)', async () => {
    const agent = await garminUser();
    expect((await agent.post('/api/activities').send({ activities: [run] })).status).toBe(201);
    const again = AddActivitiesResponse.parse(
      (await agent.post('/api/activities').send({ activities: [run, swim] })).body,
    );
    expect(again.added.map((a) => a.sport)).toEqual(['swimming']);
    expect(again.duplicates).toBe(1);
    const twiceInOne = AddActivitiesResponse.parse(
      (
        await agent.post('/api/activities').send({
          activities: [
            { ...run, startedAt: '2026-11-21T07:30:00.000Z', date: '2026-11-21' },
            { ...run, startedAt: '2026-11-21T07:30:00.000Z', date: '2026-11-21' },
          ],
        })
      ).body,
    );
    expect(twiceInOne.added).toHaveLength(1);
    expect(twiceInOne.duplicates).toBe(1);
    expect((await day(agent, '2026-11-22')).activities).toHaveLength(2);
  });

  it('the same start time can exist for two different users', async () => {
    const a = await garminUser();
    const b = await garminUser();
    expect((await a.post('/api/activities').send({ activities: [run] })).status).toBe(201);
    const res = AddActivitiesResponse.parse(
      (await b.post('/api/activities').send({ activities: [run] })).body,
    );
    expect(res.added).toHaveLength(1);
  });

  it('requires the garmin beta feature to add', async () => {
    const { agent } = await signUp(app);
    const res = await agent.post('/api/activities').send({ activities: [run] });
    expect(res.status).toBe(403);
    expect(ApiErrorBody.parse(res.body).error.message).toMatch(/Beta-features/);
    await agent.patch('/api/profile').send({ betaFeatures: ['garmin'] });
    expect((await agent.post('/api/activities').send({ activities: [run] })).status).toBe(201);
  });

  it.each([
    [{}],
    [{ activities: [] }],
    [{ activities: [{ ...run, kcal: -1 }] }],
    [{ activities: [{ ...run, kcal: 512.5 }] }],
    [{ activities: [{ ...run, durationS: 0 }] }],
    [{ activities: [{ ...run, startedAt: 'i morges' }] }],
    [{ activities: [{ ...run, date: '22-11-2026' }] }],
    [{ activities: [{ ...run, sport: '<script>' }] }],
  ])('rejects %j', async (body) => {
    const agent = await garminUser();
    expect((await agent.post('/api/activities').send(body)).status).toBe(400);
  });

  it('drops unknown fields such as a GPS track (never stored)', async () => {
    const agent = await garminUser();
    const res = await agent
      .post('/api/activities')
      .send({ activities: [{ ...run, track: [[55.6761, 12.5683]], heartRate: [120] }] });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain('55.6761');
    expect(JSON.stringify(await day(agent, '2026-11-22'))).not.toContain('55.6761');
  });

  it('rejects a bad date query', async () => {
    const agent = await garminUser();
    expect((await agent.get('/api/activities').query({ date: 'i-dag' })).status).toBe(400);
  });

  it('deletes only the user’s own activity', async () => {
    const a = await garminUser();
    const b = await garminUser();
    const [added] = AddActivitiesResponse.parse(
      (await a.post('/api/activities').send({ activities: [run] })).body,
    ).added;
    expect((await b.delete(`/api/activities/${added?.id}`)).status).toBe(404);
    expect((await a.delete(`/api/activities/${added?.id}`)).status).toBe(204);
    expect((await a.delete(`/api/activities/${added?.id}`)).status).toBe(404);
    expect((await a.delete('/api/activities/ikke-et-id')).status).toBe(400);
    expect((await day(a, '2026-11-22')).activities).toEqual([]);
  });

  it('other users never see the activities', async () => {
    const a = await garminUser();
    const b = await garminUser();
    await a.post('/api/activities').send({ activities: [run] });
    expect((await day(b, '2026-11-22')).activities).toEqual([]);
  });
});
