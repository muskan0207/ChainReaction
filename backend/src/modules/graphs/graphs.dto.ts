import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class GraphPositionDto {
  @IsNumber()
  x: number;

  @IsNumber()
  y: number;
}

export class GraphNodeDataDto {
  @IsString()
  @MaxLength(120)
  label: string;

  @IsString()
  @MaxLength(40)
  category: string;

  @IsOptional()
  @IsString()
  health?: string;

  @IsOptional()
  @IsString()
  criticality?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  criticalityScore?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  failureProbability?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10080)
  recoveryTimeMinutes?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000000)
  operationalCostPerHour?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  owner?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  capacity?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  tags?: string[];

  @IsOptional()
  @IsObject()
  customMetadata?: Record<string, string>;

  @IsOptional()
  @IsBoolean()
  isGroup?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  groupAccent?: string;
}

export class GraphNodeDto {
  @IsString()
  @MaxLength(100)
  id: string;

  @IsOptional()
  @IsString()
  type?: string;

  @ValidateNested()
  @Type(() => GraphPositionDto)
  position: GraphPositionDto;

  @ValidateNested()
  @Type(() => GraphNodeDataDto)
  data: GraphNodeDataDto;

  @IsOptional()
  @IsString()
  parentId?: string;

  @IsOptional()
  @IsNumber()
  width?: number;

  @IsOptional()
  @IsNumber()
  height?: number;
}

export class GraphEdgeDataDto {
  @IsOptional()
  @IsString()
  dependencyType?: string;

  @IsOptional()
  @IsString()
  strength?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  strengthScore?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  propagationProbability?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1440)
  propagationDelayMinutes?: number;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class GraphEdgeDto {
  @IsString()
  @MaxLength(100)
  id: string;

  @IsString()
  @MaxLength(100)
  source: string;

  @IsString()
  @MaxLength(100)
  target: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => GraphEdgeDataDto)
  data?: GraphEdgeDataDto;
}

export class SaveGraphDto {
  @ApiProperty({
    description: 'Optimistic concurrency version expected by the client',
    example: 1,
  })
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @ApiProperty({ type: [GraphNodeDto] })
  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => GraphNodeDto)
  nodes: GraphNodeDto[];

  @ApiProperty({ type: [GraphEdgeDto] })
  @IsArray()
  @ArrayMaxSize(800)
  @ValidateNested({ each: true })
  @Type(() => GraphEdgeDto)
  edges: GraphEdgeDto[];
}
