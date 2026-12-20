import { Module } from '@nestjs/common';
import { EvaluatorsController } from './evaluators.controller';
import { EvaluatorsService } from './evaluators.service';
import { JudgeService } from './judge/judge.service';
import { ScoringService } from './scoring.service';

@Module({
  controllers: [EvaluatorsController],
  providers: [EvaluatorsService, ScoringService, JudgeService],
  exports: [EvaluatorsService, ScoringService],
})
export class EvaluatorsModule {}
