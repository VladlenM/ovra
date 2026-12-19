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
  preview(@Body() b: { type: string; config?: any; output: string; expected?: string }) {
    return this.evaluators.preview(b.type, b.config, b.output, b.expected);
  }

  @Patch('evaluators/:id')
  update(@Param('id') id: string, @Body() body: EvaluatorInput) {
    this.evaluators.update(id, body);
    return { ok: true };
  }

  @Delete('evaluators/:id')
  remove(@Param('id') id: string) {
    this.evaluators.remove(id);
    return { ok: true };
  }
}
