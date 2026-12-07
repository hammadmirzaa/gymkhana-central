import { Controller, Get } from '@nestjs/common';
import { DbService } from './database/db.service.js';
import { Public } from './auth/auth.decorators.js';

@Controller('api/health')
export class HealthController {
  constructor(private readonly db: DbService) {}

  @Public()
  @Get()
  async health() {
    const out: Record<string, string> = {};
    for (const [key, name] of [['gymkhana', 'gymkhana'], ['hotel', 'hotel'], ['store', 'store']] as const) {
      try {
        await this.db.query(key, 'SELECT 1 AS ok');
        out[name] = 'ok';
      } catch (e) {
        out[name] = 'error: ' + (e as Error).message;
      }
    }
    return { status: Object.values(out).every((v) => v === 'ok') ? 'ok' : 'degraded', databases: out };
  }
}
