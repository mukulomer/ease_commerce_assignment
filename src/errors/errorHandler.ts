import { randomUUID } from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from './AppError';
import { ERROR_CODES } from './errorTypes';
import { logger } from '../utils/logger';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = (req.headers['x-request-id'] as string) ?? randomUUID();

  if (err instanceof ZodError || (err instanceof Error && 'issues' in err)) {
    const zodErr = err as ZodError;
    const fields: Record<string, string> = {};
    zodErr.issues.forEach((e) => {
      fields[e.path.join('.')] = e.message;
    });
    res.status(400).json({
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Validation failed',
        fields,
        request_id: requestId,
      },
    });
    return;
  }

  if (err instanceof AppError || (err instanceof Error && 'httpStatus' in err && 'code' in err)) {
    const appErr = err as AppError;
    logger.error({ code: appErr.code, request_id: requestId, err }, appErr.message);
    res.status(appErr.httpStatus).json({
      success: false,
      error: {
        code: appErr.code,
        message: appErr.message,
        fields: appErr.fields,
        request_id: requestId,
      },
    });
    return;
  }

  logger.error({ request_id: requestId, err }, 'Unexpected error');
  res.status(500).json({
    success: false,
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected error occurred',
      request_id: requestId,
    },
  });
}
