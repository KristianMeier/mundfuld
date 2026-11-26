import { ParseResult, ParseRequest } from '@mundfuld/shared';
import * as z from 'zod/mini';
import './zod-setup';

describe('zod/mini in jitless mode (as in Hermes)', () => {
  it('is switched to jitless and still validates the shared schemas', () => {
    expect(z.config().jitless).toBe(true);
    expect(ParseResult.parse({ aiRequestId: 'r1', items: [], skipped: [] })).toEqual({
      aiRequestId: 'r1',
      items: [],
      skipped: [],
    });
    expect(ParseRequest.safeParse({ text: '', localTime: '2026-11-27T08:15' }).success).toBe(false);
    expect(ParseRequest.safeParse({ text: 'ost', localTime: 'i går' }).success).toBe(false);
  });
});
