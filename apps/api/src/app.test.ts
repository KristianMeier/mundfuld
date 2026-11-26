import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ApiErrorBody, HealthResponse } from '@mundfuld/shared';
import { createApp } from './app.js';

const app = createApp();

describe('GET /api/health', () => {
  it('returns a valid health payload', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(HealthResponse.parse(res.body).status).toBe('ok');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('sets security headers and hides Express', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('error handling', () => {
  it('returns a Danish 404 in the shared error format', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(ApiErrorBody.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('turns malformed JSON into BAD_REQUEST', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{not json');
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(res.body).error.code).toBe('BAD_REQUEST');
  });

  it('turns an oversized body into PAYLOAD_TOO_LARGE', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ x: 'a'.repeat(1_100_000) }));
    expect(res.status).toBe(413);
    expect(ApiErrorBody.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
