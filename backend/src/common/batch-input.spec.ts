import { EventsBatchDto } from '../events/dto/events-batch.dto';
import { SessionsBatchDto } from '../sessions/dto/sessions-batch.dto';
import { normalizeBatchBody } from './batch-input';
import { validateDto } from './validation';

describe('flexible batch input', () => {
  it('normalizes an event array and a single event to { events }', () => {
    const event = { eventId: 'e1', type: 'open_app' };
    expect(normalizeBatchBody([event], 'events')).toEqual({ events: [event] });
    expect(normalizeBatchBody(event, 'events')).toEqual({ events: [event] });
    expect(normalizeBatchBody({ events: [event], deviceId: 'x' }, 'events')).toEqual({
      events: [event],
      deviceId: 'x',
    });
  });

  it('normalizes a single session and array to { sessions }', () => {
    const session = { sessionId: 's1', startedAt: '2026-12-31T12:00:00.000Z' };
    expect(normalizeBatchBody(session, 'sessions')).toEqual({ sessions: [session] });
    expect(normalizeBatchBody([session], 'sessions')).toEqual({ sessions: [session] });
  });

  it('validates normalized EventsBatchDto and rejects malformed events', async () => {
    const dto = await validateDto(
      EventsBatchDto,
      normalizeBatchBody([{ eventId: 'e1', type: 'view_film', metadata: { filmId: 301 } }], 'events'),
    );
    expect(dto.events).toHaveLength(1);
    await expect(
      validateDto(EventsBatchDto, normalizeBatchBody([{ type: 'view_film' }], 'events')),
    ).rejects.toBeInstanceOf(Error);
  });

  it('validates sessions and enforces a non-empty batch', async () => {
    const dto = await validateDto(
      SessionsBatchDto,
      normalizeBatchBody(
        { sessionId: 's1', startedAt: '2026-12-31T12:00:00.000Z', durationSeconds: 42 },
        'sessions',
      ),
    );
    expect(dto.sessions[0].durationSeconds).toBe(42);
    await expect(validateDto(SessionsBatchDto, normalizeBatchBody([], 'sessions'))).rejects.toBeInstanceOf(Error);
  });
});

