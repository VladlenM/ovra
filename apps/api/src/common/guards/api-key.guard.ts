import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { ApiKeysService } from '../../modules/api-keys/api-keys.service';

/** Protects the endpoints apps send data to (`/v1/*`). Accepts `Authorization: Bearer <key>`. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly keys: ApiKeysService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization ?? '';
    const key = header.startsWith('Bearer ') ? header.slice(7) : (req.headers['x-ovra-key'] as string | undefined);
    if (!this.keys.verify(key)) throw new UnauthorizedException('Missing or unknown Ovra API key.');
    return true;
  }
}
