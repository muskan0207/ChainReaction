import { ApiProperty } from '@nestjs/swagger';
import { IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class GenerateGraphAiDto {
  @ApiProperty({ example: 'A global SaaS billing platform with API Gateway, Postgres, Redis, and Stripe.' })
  @IsString()
  @MinLength(8)
  @MaxLength(2400)
  prompt: string;

  @ApiProperty({ required: false, default: 'software' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  domain?: string;
}

export class AnalyzeSimulationAiDto {
  @ApiProperty({ example: 'Global Checkout Platform' })
  @IsString()
  @MaxLength(120)
  projectName: string;

  @ApiProperty({ type: Object })
  @IsObject()
  simulationContext: Record<string, unknown>;
}

export class SuggestImprovementsAiDto {
  @ApiProperty({ type: Object })
  @IsObject()
  graphContext: Record<string, unknown>;
}
