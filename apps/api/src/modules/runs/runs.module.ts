import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { DatasetsModule } from '../datasets/datasets.module';
import { TracesModule } from '../traces/traces.module';
import { RunsController, SdkRunsController } from './runs.controller';
import { RunsService } from './runs.service';

@Module({
  imports: [ApiKeysModule, DatasetsModule, TracesModule],
  controllers: [RunsController, SdkRunsController],
  providers: [RunsService],
})
export class RunsModule {}
