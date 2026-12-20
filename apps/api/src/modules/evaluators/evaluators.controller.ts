import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { EvaluatorInput, EvaluatorsService } from './evaluators.service';

@Controller('api')
export class EvaluatorsController {
  constructor(private readonly evaluators: EvaluatorsService) {}

  @Get('evaluator-types')
  types() {
    return this.evaluators.types();
  }

  @Get('evaluators')
  list() {
    return this.evaluators.list();
  }

  @Post('evaluators')
  create(@Body() body: EvaluatorInput) {
    return this.evaluators.create(body);
  }

  @Post('evaluators/preview')
  preview(@Body() b: { type: string; config?: any; output?: string; expected?: string; traceId?: string }) {
    return this.evaluators.preview(b);
  }

  @Patch('evaluators/:id')
  update(@Param('id') id: string, @Body() body: EvaluatorInput) {
    this.evaluators.update(id, body);
    return { ok: true };
  }

  /** Score earlier answers this evaluator hasn't scored yet. */
  @Post('evaluators/:id/score-past')
  scorePast(@Param('id') id: string, @Body() b: { limit?: number }) {
    return this.evaluators.scorePast(id, b?.limit);
  }

  /** Try again where the AI judge failed or waited for a key. */
  @Post('evaluators/:id/retry')
  retry(@Param('id') id: string) {
    return this.evaluators.retryFailed(id);
  }

  @Post('judge/test')
  testJudge() {
    return this.evaluators.testJudge();
  }

  @Delete('evaluators/:id')
  remove(@Param('id') id: string) {
    this.evaluators.remove(id);
    return { ok: true };
  }
}
