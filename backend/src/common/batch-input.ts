/**
 * Гибкий контракт батчей: принимает { [key]: [...] }, голый массив или одиночный объект.
 * Нормализация выполняется до ручной валидации DTO в контроллере.
 */
export const normalizeBatchBody = (value: unknown, key: 'events' | 'sessions'): unknown => {
  if (Array.isArray(value)) return { [key]: value };
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record[key])) return record;
    if (key === 'events' && typeof record.eventId === 'string') {
      return { events: [record] };
    }
    if (key === 'sessions' && typeof record.sessionId === 'string') {
      return { sessions: [record] };
    }
  }
  return value;
};

