import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map } from 'rxjs';
import { toDotNetJson } from './dotnet-json.js';

@Injectable()
export class DotNetJsonInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map((v) => toDotNetJson(v)));
  }
}
