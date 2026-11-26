import * as z from 'zod/mini';

export const HealthResponse = z.object({
  status: z.literal('ok'),
  service: z.literal('mundfuld-api'),
  version: z.string(),
  time: z.iso.datetime(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
