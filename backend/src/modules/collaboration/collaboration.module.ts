import { Module } from '@nestjs/common';
import { GraphsModule } from '../graphs/graphs.module';
import { CollaborationGateway } from './collaboration.gateway';

@Module({
  imports: [GraphsModule],
  providers: [CollaborationGateway],
  exports: [CollaborationGateway],
})
export class CollaborationModule {}
