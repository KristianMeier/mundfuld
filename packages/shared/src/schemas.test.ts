import { describe, expect, it } from 'vitest';
import { ApiErrorBody, HealthResponse, apiError } from './index.js';

describe('apiError', () => {
  it('builds a body that matches the shared error schema', () => {
    const body = apiError('NOT_FOUND', 'Siden findes ikke.');
    expect(ApiErrorBody.parse(body)).toEqual({
      error: { code: 'NOT_FOUND', message: 'Siden findes ikke.' },
    });
  });

  it('rejects unknown error codes', () => {
    expect(ApiErrorBody.safeParse({ error: { code: 'NOPE', message: 'x' } }).success).toBe(false);
  });
});

describe('HealthResponse', () => {
  it('accepts a valid health payload', () => {
    const payload = {
      status: 'ok',
      service: 'mundfuld-api',
      version: '0.1.0',
      time: new Date().toISOString(),
    };
    expect(HealthResponse.parse(payload)).toEqual(payload);
  });

  it('rejects a non-ISO time', () => {
    const result = HealthResponse.safeParse({
      status: 'ok',
      service: 'mundfuld-api',
      version: '0.1.0',
      time: 'yesterday',
    });
    expect(result.success).toBe(false);
  });
});
