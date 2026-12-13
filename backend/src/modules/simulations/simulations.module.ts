import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { GraphsModule } from '../graphs/graphs.module';
import { SimulationsController } from './simulations.controller';
import {
  SIMULATION_QUEUE_NAME,
  SimulationsProcessor,
} from './simulations.processor';
import { SimulationsService } from './simulations.service';

const redisEnabled = process.env.DISABLE_REDIS_QUEUE !== 'true';

@Module({
  imports: [
    GraphsModule,
    ...(redisEnabled
      ? [
          BullModule.registerQueue({
            name: SIMULATION_QUEUE_NAME,
          }),
        ]
      : []),
  ],
  controllers: [SimulationsController],
  providers: [
    SimulationsService,
    ...(redisEnabled ? [SimulationsProcessor] : []),
  ],
  exports: [SimulationsService],
})
export class SimulationsModule {}
