import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { DatasetsModule } from '../datasets/datasets.module';
import { EvaluatorsModule } from '../evaluators/evaluators.module';
import { OverviewController } from './overview.controller';
import { OverviewService } from './overview.service';

@Module({
  imports: [ApiKeysModule, DatasetsModule, EvaluatorsModule],
  controllers: [OverviewController],
  providers: [OverviewService],
})
export class OverviewModule {}
