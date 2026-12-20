import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { DatasetsModule } from './modules/datasets/datasets.module';
import { EvaluatorsModule } from './modules/evaluators/evaluators.module';
import { IngestModule } from './modules/ingest/ingest.module';
import { OverviewModule } from './modules/overview/overview.module';
import { RunsModule } from './modules/runs/runs.module';
import { SettingsModule } from './modules/settings/settings.module';
import { TracesModule } from './modules/traces/traces.module';

@Module({
  imports: [DatabaseModule, SettingsModule, ApiKeysModule, IngestModule, TracesModule, EvaluatorsModule, DatasetsModule, RunsModule, OverviewModule],
})
export class AppModule {}
