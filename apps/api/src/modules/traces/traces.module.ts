import { Module } from '@nestjs/common';
import { EvaluatorsModule } from '../evaluators/evaluators.module';
import { TracesController } from './traces.controller';
import { TracesService } from './traces.service';

@Module({
  imports: [EvaluatorsModule],
  controllers: [TracesController],
  providers: [TracesService],
  exports: [TracesService],
})
export class TracesModule {}
