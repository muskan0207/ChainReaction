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
} from 'class-validator';
import { EXECUTION_MODES, FAILURE_MODES } from '../scenarios/scenarios.dto';

export class RunSimulationDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  scenarioId?: string;

  @ApiProperty({ example: 'Database Failover Outage' })
  @IsString()
  @MaxLength(120)
  scenarioName: string;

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

  @ApiProperty({ enum: EXECUTION_MODES, default: 'deterministic' })
  @IsIn(EXECUTION_MODES)
  mode: (typeof EXECUTION_MODES)[number];

  @ApiProperty({ default: 42 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  seed: number;

  @ApiProperty({ default: true })
  @IsBoolean()
  includeRecovery: boolean;

  @ApiProperty({ default: true })
  @IsBoolean()
  redundancyProtection: boolean;
}

export class SubmitMonteCarloJobDto extends RunSimulationDto {
  @ApiProperty({ minimum: 10, maximum: 500, default: 100 })
  @IsInt()
  @Min(10)
  @Max(500)
  iterations: number;
}
