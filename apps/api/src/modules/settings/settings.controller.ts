import { Body, Controller, Get, Put } from '@nestjs/common';
import { SettingsService } from './settings.service';

@Controller('api/settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('judge')
  judge() {
    return this.settings.judgeView();
  }

  @Put('judge')
  update(@Body() body: { apiKey?: string; clearKey?: boolean; model?: string; baseUrl?: string | null }) {
    this.settings.updateJudge(body ?? {});
    return this.settings.judgeView();
  }
}
