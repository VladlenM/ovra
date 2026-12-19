import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { DatasetsModule } from './modules/datasets/datasets.module';
import { EvaluatorsModule } from './modules/evaluators/evaluators.module';
import { IngestModule } from './modules/ingest/ingest.module';
import { OverviewModule } from './modules/overview/overview.module';
import { RunsModule } from './modules/runs/runs.module';
import { TracesModule } from './modules/traces/traces.module';

@Module({
  imports: [DatabaseModule, ApiKeysModule, IngestModule, TracesModule, EvaluatorsModule, DatasetsModule, RunsModule, OverviewModule],
})
export class AppModule {}
