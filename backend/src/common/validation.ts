import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

const flattenErrors = (errors: ValidationError[], parent = ''): string[] => {
  const result: string[] = [];
  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    result.push(...Object.values(error.constraints ?? {}).map((message) => `${path}: ${message}`));
    if (error.children?.length) result.push(...flattenErrors(error.children, path));
  }
  return result;
};

/**
 * Ручная валидация DTO для «гибких» тел запроса (батчи событий/сессий).
 * Нужна потому, что глобальный ValidationPipe выполняется раньше параметр-пайпов
 * и не умеет сначала привести массив/одиночный объект к обёртке { events | sessions }.
 */
export const validateDto = async <T extends object>(
  cls: new () => T,
  value: unknown,
): Promise<T> => {
  const instance = plainToInstance(cls, value);
  const errors = await validate(instance as object, {
    whitelist: true,
    forbidNonWhitelisted: false,
    validationError: { target: false, value: false },
  });
  if (errors.length > 0) {
    throw new BadRequestException({
      statusCode: 400,
      message: 'Validation failed',
      errors: flattenErrors(errors),
    });
  }
  return instance as T;
};

