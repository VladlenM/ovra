import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../../common/guards/api-key.guard';
import { RunsService } from './runs.service';

/** Used by the web app. */
@Controller('api')
export class RunsController {
  constructor(private readonly runs: RunsService) {}

  @Get('datasets/:id/runs')
  list(@Param('id') datasetId: string) {
    return this.runs.listForDataset(datasetId);
  }

  @Get('runs/:id')
  detail(@Param('id') id: string) {
    return this.runs.detail(id);
  }

  @Get('compare')
  compare(@Query('a') a: string, @Query('b') b: string) {
    return this.runs.compare(a, b);
  }

  @Delete('runs/:id')
  remove(@Param('id') id: string) {
    this.runs.remove(id);
    return { ok: true };
  }
}

/** Used by the SDK's `runExperiment()`; needs an API key. */
@Controller('v1/runs')
@UseGuards(ApiKeyGuard)
export class SdkRunsController {
  constructor(private readonly runs: RunsService) {}

  @Post()
  start(@Body() body: { dataset: string; name?: string }) {
    return this.runs.start(body.dataset, body.name);
  }
}
