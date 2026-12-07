import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ACTION_OF, IS_PUBLIC, REQUIRE, RIGHT_OF, type AuthUser } from './auth.decorators.js';
import { PermissionService } from './permission.service.js';

/** Every route needs a valid login token unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly jwt: JwtService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers['authorization'] ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new UnauthorizedException('Login required');
    try {
      const p = await this.jwt.verifyAsync(token);
      req.user = { userId: p.sub, email: p.email, roleId: p.roleId ?? null, roleName: p.roleName ?? null } as AuthUser;
      return true;
    } catch {
      throw new UnauthorizedException('Session expired or invalid. Please sign in again.');
    }
  }
}

/** Checks the @Require(right, action) metadata. Super Admin is never locked out. */
@Injectable()
export class RightsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly perms: PermissionService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    let need = this.reflector.getAllAndOverride<{ right: string; action: any } | null | undefined>(REQUIRE, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    // shared-right controllers: @RightFor('HALL') on the class + @Act('view') on each route
    const classRight = this.reflector.get<string | undefined>(RIGHT_OF, ctx.getClass());
    const act = this.reflector.get<any>(ACTION_OF, ctx.getHandler());
    if (need === undefined && classRight && act) need = { right: classRight, action: act };
    // undefined = the route author forgot to declare a right: deny rather than silently allow.
    if (need === undefined) throw new ForbiddenException('This action has not been assigned an access right.');
    if (need === null) return true; // @LoggedIn()
    const user: AuthUser = ctx.switchToHttp().getRequest().user;
    if (user.roleName === 'Super Admin') return true;
    if (await this.perms.hasPermission(user.userId, need.right, need.action)) return true;
    throw new ForbiddenException(`You do not have permission (${need.right}: ${need.action}).`);
  }
}
