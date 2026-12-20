import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { DatasetsService } from '../datasets/datasets.service';
import { ApiKeyGuard } from '../../common/guards/api-key.guard';
import { RunnerService, StartInput } from './runner.service';
import { RunsService } from './runs.service';

/** Used by the web app. */
@Controller('api')
export class RunsController {
  constructor(private readonly runs: RunsService, private readonly runner: RunnerService, private readonly datasets: DatasetsService) {}

  /** Start a run from Ovra: against your app's endpoint, or with a prompt. */
  @Post('datasets/:id/runs')
  start(@Param('id') datasetId: string, @Body() body: StartInput) {
    return this.runner.start(datasetId, body);
  }

  /** The settings the last run of this dataset used, to prefill the dialog. */
  @Get('datasets/:id/run-defaults')
  defaults(@Param('id') datasetId: string) {
    return this.datasets.runDefaults(datasetId);
  }

  /** Same settings, new run. */
  @Post('runs/:id/again')
  again(@Param('id') id: string) {
    const r = this.runs.raw(id);
    const config = JSON.parse(r.config ?? '{}');
    if (r.mode === 'app') return this.runner.start(r.dataset_id, { mode: 'app', app: config });
    if (r.mode === 'prompt') return this.runner.start(r.dataset_id, { mode: 'prompt', prompt: config });
    throw new BadRequestException('This run came from a script. Run the script again.');
  }

  @Post('runs/:id/stop')
  stop(@Param('id') id: string) {
    return this.runner.stop(id);
  }

  /** "Test connection" in the run dialog. */
  @Post('endpoint-test')
  test(@Body() body: { url: string }) {
    return this.runner.ping(body?.url);
  }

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

/** For scripts that fill datasets (e.g. a snapshot of today's inputs); needs an API key. */
@Controller('v1/datasets')
@UseGuards(ApiKeyGuard)
export class SdkDatasetsController {
  constructor(private readonly datasets: DatasetsService) {}

  /** Adds rows to a dataset by name, creating the dataset if it doesn't exist yet. Objects are stored as JSON. */
  @Post(':name/items')
  add(@Param('name') name: string, @Body() body: { items?: { input: unknown; expected?: unknown; notes?: string }[]; description?: string }) {
    const ds = this.datasets.findByNameOrId(name) ?? this.datasets.create(name, body?.description ?? '');
    return { dataset: { id: ds.id, name: ds.name }, ...this.datasets.addItems(ds.id, body?.items ?? []) };
  }
}
