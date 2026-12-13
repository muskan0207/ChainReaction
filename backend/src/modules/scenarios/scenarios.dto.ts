import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const FAILURE_MODES = [
  'complete-outage',
  'degraded-latency',
  'capacity-drop',
  'partition',
] as const;

export const EXECUTION_MODES = ['deterministic', 'probabilistic'] as const;

export class CreateScenarioDto {
  @ApiProperty({ example: 'Primary DB Outage' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ type: [String], example: ['node_db_primary'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsString({ each: true })
  triggerNodeIds: string[];

  @ApiProperty({ enum: FAILURE_MODES, default: 'complete-outage' })
  @IsIn(FAILURE_MODES)
  failureMode: (typeof FAILURE_MODES)[number];

  @ApiProperty({ minimum: 0.1, maximum: 1.0, default: 1.0 })
  @IsNumber()
  @Min(0.1)
  @Max(1.0)
  severity: number;

  @ApiProperty({ required: false, enum: EXECUTION_MODES, default: 'deterministic' })
  @IsOptional()
  @IsIn(EXECUTION_MODES)
  mode?: (typeof EXECUTION_MODES)[number];

  @ApiProperty({ required: false, default: 42 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  seed?: number;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  includeRecovery?: boolean;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  redundancyProtection?: boolean;
}
