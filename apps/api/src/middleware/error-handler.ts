import type { ErrorRequestHandler, RequestHandler } from 'express';
import { apiError } from '@mundfuld/shared';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(apiError('NOT_FOUND', 'Siden findes ikke.'));
};

/** Errors thrown by body-parser carry a `status` and a `type`. */
function httpStatusOf(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 600) return status;
  }
  return undefined;
}

export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  const status = httpStatusOf(err);

  if (status === 413) {
    res.status(413).json(apiError('PAYLOAD_TOO_LARGE', 'Filen er for stor. Prøv med en mindre.'));
    return;
  }
  if (status !== undefined && status < 500) {
    res.status(400).json(apiError('BAD_REQUEST', 'Forespørgslen kunne ikke forstås.'));
    return;
  }

  // Log without request bodies: they may contain health data.
  console.error('Unhandled error:', err instanceof Error ? err.stack : err);
  res.status(500).json(apiError('INTERNAL_ERROR', 'Noget gik galt hos os. Prøv igen om lidt.'));
};
