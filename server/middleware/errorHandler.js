import { ApiResponse } from './responseEnvelope.js';
import { logger } from './logger.js';

const ERROR_MAP = {
  AuthError:       { status: 401, code: 'ERR_UNAUTHORIZED' },
  ForbiddenError:  { status: 403, code: 'ERR_FORBIDDEN' },
  NotFoundError:   { status: 404, code: 'ERR_NOT_FOUND' },
  ConflictError:   { status: 409, code: 'ERR_CONFLICT' },
  ValidationError: { status: 400, code: 'ERR_VALIDATION' },
};

export class NotFoundError extends Error { constructor(m) { super(m); this.name = 'NotFoundError'; } }
export class ConflictError extends Error { constructor(m) { super(m); this.name = 'ConflictError'; } }
export class ForbiddenError extends Error { constructor(m) { super(m); this.name = 'ForbiddenError'; } }

// `next` is unused but must stay: Express only treats a handler as an error
// handler if it declares four parameters. The lint config allows it by name.
export function errorHandler(err, req, res, next) {
  const mapped = ERROR_MAP[err.name];
  const status = mapped?.status ?? 500;
  const code   = mapped?.code   ?? 'ERR_INTERNAL';

  if (status >= 500) {
    logger.error(err.message, { stack: err.stack, requestId: req.id, path: req.path });
  } else {
    logger.warn(err.message, { code, requestId: req.id, path: req.path });
  }

  res.status(status).json(
    ApiResponse.error(
      status >= 500 ? 'An unexpected error occurred' : err.message,
      code,
      status,
      err.issues ?? []
    )
  );
}
