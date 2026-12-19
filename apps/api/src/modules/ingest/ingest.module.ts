import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { TracesModule } from '../traces/traces.module';
import { IngestController } from './ingest.controller';
import { IngestService } from './ingest.service';

@Module({
  imports: [ApiKeysModule, TracesModule],
  controllers: [IngestController],
  providers: [IngestService],
})
export class IngestModule {}
