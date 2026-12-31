import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('HTTP');

/**
 * Логируем только метод, путь (без query string) и результат.
 * Тела запросов, Authorization и query-параметры (коды сопряжения, токены) не попадают в лог.
 */
export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const startedAt = Date.now();
  res.on('finish', () => {
    if (req.path === '/api/v1/health') return;
    logger.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - startedAt}ms`);
  });
  next();
};

