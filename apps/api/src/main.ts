import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AppController, IngestController } from './controllers';
import { ensureFirstKey } from './store';

@Module({ controllers: [IngestController, AppController] })
class AppModule {}

async function main() {
  ensureFirstKey();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
  app.useBodyParser('json', { limit: '20mb' });
  app.enableCors();

  // Serve the built web app from the same port, so one process is all you run.
  const web = resolve(process.env.OVRA_WEB ?? join(__dirname, '../../web/dist'));
  if (existsSync(web)) {
    const express = app.getHttpAdapter().getInstance();
    app.useStaticAssets(web);
    express.get(/^(?!\/(api|v1)\b).*/, (_req: any, res: any) => res.sendFile(join(web, 'index.html')));
  }

  const port = Number(process.env.PORT ?? 4600);
  await app.listen(port);
  const dev = process.argv.includes('--dev');
  console.log(dev
    ? `\n  Ovra is running → open http://localhost:5173  (API on :${port})\n`
    : `\n  Ovra is running → http://localhost:${port}\n`);
}

main();
