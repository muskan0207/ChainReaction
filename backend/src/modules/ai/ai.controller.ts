import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/auth.decorators';
import {
  AnalyzeSimulationAiDto,
  GenerateGraphAiDto,
  SuggestImprovementsAiDto,
} from './ai.dto';
import { AiService } from './ai.service';

@ApiTags('AI Services')
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Public()
  @Get('status')
  @ApiOperation({ summary: 'Check whether Gemini AI is configured on the server' })
  status() {
    return this.aiService.getStatus();
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('generate-graph')
  @ApiOperation({ summary: 'Generate a validated dependency graph proposal from text' })
  generateGraph(@Body() dto: GenerateGraphAiDto) {
    return this.aiService.generateGraphProposal(dto);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('analyze-simulation')
  @ApiOperation({ summary: 'Explain a deterministic simulation run in plain language' })
  analyzeSimulation(@Body() dto: AnalyzeSimulationAiDto) {
    return this.aiService.analyzeSimulation(dto);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('suggest-improvements')
  @ApiOperation({ summary: 'Audit topology for missing dependencies and resilience nodes' })
  suggestImprovements(@Body() dto: SuggestImprovementsAiDto) {
    return this.aiService.suggestImprovements(dto);
  }
}
