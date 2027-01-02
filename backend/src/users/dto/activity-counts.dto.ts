import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const ACTIVITY_COUNTER_KEYS = [
  'activityEvents',
  'sessions',
  'favorites',
  'watchHistory',
  'resumePoints',
] as const;

export type ActivityCounterKey = (typeof ACTIVITY_COUNTER_KEYS)[number];
export type ActivityCounts = Record<ActivityCounterKey, number>;
export type ActivityOffsets = Partial<ActivityCounts>;

export const EMPTY_ACTIVITY_COUNTS: ActivityCounts = {
  activityEvents: 0,
  sessions: 0,
  favorites: 0,
  watchHistory: 0,
  resumePoints: 0,
};

export class ActivityCountsDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 1_000_000_000, example: 128 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  activityEvents?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1_000_000_000, example: 24 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  sessions?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1_000_000_000, example: 12 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  favorites?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1_000_000_000, example: 30 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  watchHistory?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1_000_000_000, example: 8 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  resumePoints?: number;
}
