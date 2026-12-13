import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { GraphEdgeDto, GraphNodeDto } from '../graphs/graphs.dto';

export const DOMAIN_VALUES = [
  'software',
  'operations',
  'supply-chain',
  'infrastructure',
  'healthcare',
  'education',
  'cloud',
] as const;

export class CreateProjectDto {
  @ApiProperty({ example: 'Global Checkout Platform' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ enum: DOMAIN_VALUES, default: 'software' })
  @IsIn(DOMAIN_VALUES)
  domain: (typeof DOMAIN_VALUES)[number];

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  templateId?: string;

  @ApiProperty({ required: false, type: [GraphNodeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => GraphNodeDto)
  nodes?: GraphNodeDto[];

  @ApiProperty({ required: false, type: [GraphEdgeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(800)
  @ValidateNested({ each: true })
  @Type(() => GraphEdgeDto)
  edges?: GraphEdgeDto[];
}

export class UpdateProjectDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ required: false, enum: DOMAIN_VALUES })
  @IsOptional()
  @IsIn(DOMAIN_VALUES)
  domain?: (typeof DOMAIN_VALUES)[number];
}
