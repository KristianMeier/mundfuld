import * as z from 'zod/mini';

/**
 * Hermes compiles `new Function(...)` at runtime (slow) or not at all, so tell Zod not to try
 * its eval-based fast path. Validation results are identical (docs/decisions/M11.md, decision 5).
 */
z.config({ jitless: true });
