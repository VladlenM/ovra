import { Controller, Get } from '@nestjs/common';
import { OverviewService } from './overview.service';

@Controller('api')
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get('overview')
  get() {
    return this.overview.get();
  }

  @Get('dashboard')
  dashboard() {
    return this.overview.dashboard();
  }
}
