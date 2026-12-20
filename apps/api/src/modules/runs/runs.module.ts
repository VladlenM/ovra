import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { DatasetsModule } from '../datasets/datasets.module';
import { TracesModule } from '../traces/traces.module';
import { RunnerService } from './runner.service';
import { RunsController, SdkDatasetsController, SdkRunsController } from './runs.controller';
import { RunsService } from './runs.service';

@Module({
  imports: [ApiKeysModule, DatasetsModule, TracesModule],
  controllers: [RunsController, SdkRunsController, SdkDatasetsController],
  providers: [RunsService, RunnerService],
})
export class RunsModule {}
