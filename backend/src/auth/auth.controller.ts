import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Req } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { DbService } from '../database/db.service.js';
import { blank, ci } from '../common/dotnet-json.js';
import { LoggedIn, Public, Require, type AuthUser } from './auth.decorators.js';
import { PermissionService } from './permission.service.js';
import { LoginThrottle } from './login-throttle.js';

const ok = (message: string, extra: object = {}) => ({ isSuccess: true, message, ...extra });
const bad = (message: string) => ({ isSuccess: false, message });
const err = (e: any) => bad('Error: ' + (e?.message ?? e));

const USER_LIST_SQL = `SELECT u.id, u.name, u.email, u.role_id AS roleId, ISNULL(r.role_name, '-') AS roleName,
  u.branch_id AS branchId, u.brand_id AS brandId, u.application_id AS applicationId,
  u.user_photo AS userPhoto, u.created_at AS createdAt
  FROM users u LEFT JOIN roles r ON r.id = u.role_id`;

@Controller('api/Auth')
export class AuthController {
  private readonly throttle = new LoginThrottle();

  constructor(
    private readonly db: DbService,
    private readonly jwt: JwtService,
    private readonly perms: PermissionService,
  ) {}

  /** Staff may change their own password; anything about another user needs the USER right. */
  private async selfOr(req: { user: AuthUser }, id: number, action: 'edit' | 'view') {
    if (req.user.userId === id) return true;
    if (req.user.roleName === 'Super Admin') return true;
    return this.perms.hasPermission(req.user.userId, 'USER', action);
  }

  @Public()
  @Post('dashboard-login')
  @HttpCode(200)
  async login(@Body() body: any, @Req() req: any) {
    const b = ci(body);
    const username = String(b.username ?? '');
    const password = String(b.password ?? '');
    const key = `${username.toLowerCase()}|${req.ip}`;
    const wait = this.throttle.blockedFor(key);
    if (wait > 0) return bad(`Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`);
    try {
      const users = await this.db.query('gymkhana', 'SELECT * FROM users WHERE email = @e', { e: username });
      const user = users[0];
      if (!user || !user.password || !(await bcrypt.compare(password, user.password))) {
        this.throttle.fail(key);
        return bad('Email or Password is wrong');
      }
      this.throttle.reset(key);
      const roles = await this.db.query('gymkhana', 'SELECT * FROM roles WHERE id = @id', { id: user.role_id });
      const role = roles[0];
      if (!role) return bad('Role not found');
      // Same behaviour as the old system: the "games" role is for the attendance app, not the dashboard.
      if (role.role_name === 'games') return ok('Role Name is Game Please contact with Admin');
      const permissions = await this.perms.getUserPermissions(user.id);
      const token = await this.jwt.signAsync({
        sub: user.id,
        email: user.email,
        roleId: user.role_id,
        roleName: role.role_name,
      });
      return {
        isSuccess: true,
        message: 'Record get successfully',
        token,
        result: {
          applicationId: user.application_id,
          branchId: user.branch_id,
          brandId: user.brand_id,
          resturantId: null, // kept for compatibility: the old login result always carried this field
          roleId: user.role_id,
          roleName: role.role_name,
          userName: user.email,
          userPhoto: user.user_photo,
          userId: user.id,
        },
        permissions,
      };
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'create')
  @Post('register')
  @HttpCode(200)
  async register(@Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      if (blank(b.email) || blank(b.password)) return bad('Email and Password are required');
      if ((await this.db.query('gymkhana', 'SELECT 1 x FROM users WHERE email = @e', { e: b.email })).length)
        return bad('Email already exists');
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM roles WHERE id = @r', { r: b.roleid })).length)
        return bad('Invalid Role');
      if (String(b.password).length < 6) return bad('Password must be at least 6 characters');
      const hash = await bcrypt.hash(String(b.password), 11);
      const rows = await this.db.query(
        'gymkhana',
        `INSERT INTO users (name, email, password, role_id, branch_id, brand_id, application_id, user_photo, created_at, updated_at, created_by)
         OUTPUT INSERTED.id AS id
         VALUES (@name, @email, @pw, @role, @branch, @brand, @app, @photo, GETDATE(), GETDATE(), @by)`,
        {
          name: b.name ?? null,
          email: b.email,
          pw: hash,
          role: b.roleid,
          branch: b.branchid ?? null,
          brand: b.brandid ?? null,
          app: b.applicationid ?? null,
          photo: b.userphoto ?? '-',
          by: b.createdby ?? req.user.userId,
        },
      );
      return ok('User registered successfully', { userId: rows[0].id });
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'edit')
  @Put('update-user/:id')
  async updateUser(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      const users = await this.db.query('gymkhana', 'SELECT * FROM users WHERE id = @id', { id });
      if (!users.length) return bad('User not found');
      const u = users[0];
      const sets: string[] = [];
      const p: Record<string, any> = { id };
      if (!blank(b.email) && b.email !== u.email) {
        if ((await this.db.query('gymkhana', 'SELECT 1 x FROM users WHERE email = @e AND id <> @id', { e: b.email, id })).length)
          return bad('Email already exists');
        sets.push('email = @email');
        p.email = b.email;
      }
      if (!blank(b.name)) { sets.push('name = @name'); p.name = b.name; }
      if (b.roleid !== undefined && b.roleid !== null) {
        if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM roles WHERE id = @r', { r: b.roleid })).length)
          return bad('Invalid Role');
        sets.push('role_id = @role'); p.role = b.roleid;
      }
      if (b.branchid != null) { sets.push('branch_id = @branch'); p.branch = b.branchid; }
      if (b.brandid != null) { sets.push('brand_id = @brand'); p.brand = b.brandid; }
      if (b.applicationid != null) { sets.push('application_id = @app'); p.app = b.applicationid; }
      if (!blank(b.userphoto)) { sets.push('user_photo = @photo'); p.photo = b.userphoto; }
      sets.push('updated_at = GETDATE()', 'updated_by = @by');
      p.by = b.updatedby ?? req.user.userId;
      await this.db.query('gymkhana', `UPDATE users SET ${sets.join(', ')} WHERE id = @id`, p);
      return ok('User updated successfully');
    } catch (e) {
      return err(e);
    }
  }

  @LoggedIn()
  @Put('change-password/:id')
  async changePassword(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      // Only your own password (the old API let anyone change anyone's, if they knew the old one).
      if (req.user.userId !== id) return bad('You can only change your own password');
      const users = await this.db.query('gymkhana', 'SELECT password FROM users WHERE id = @id', { id });
      if (!users.length) return bad('User not found');
      if (!(await bcrypt.compare(String(b.oldpassword ?? ''), users[0].password))) return bad('Old password is incorrect');
      if (blank(b.newpassword) || String(b.newpassword).length < 6) return bad('New password must be at least 6 characters');
      await this.db.query('gymkhana', 'UPDATE users SET password = @pw, updated_at = GETDATE() WHERE id = @id', {
        pw: await bcrypt.hash(String(b.newpassword), 11),
        id,
      });
      return ok('Password changed successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'edit')
  @Put('reset-password/:id')
  async resetPassword(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM users WHERE id = @id', { id })).length) return bad('User not found');
      if (blank(b.newpassword) || String(b.newpassword).length < 6) return bad('Password must be at least 6 characters');
      await this.db.query(
        'gymkhana',
        'UPDATE users SET password = @pw, updated_at = GETDATE(), updated_by = @by WHERE id = @id',
        { pw: await bcrypt.hash(String(b.newpassword), 11), by: b.resetby ?? req.user.userId, id },
      );
      return ok('Password reset successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'delete')
  @Delete('delete-user/:id')
  async deleteUser(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    try {
      if (id === req.user.userId) return bad('You cannot delete your own account');
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM users WHERE id = @id', { id })).length) return bad('User not found');
      await this.db.query('gymkhana', 'DELETE FROM users WHERE id = @id', { id });
      return ok('User deleted successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'view')
  @Get('users')
  async users() {
    try {
      return ok('Users retrieved successfully', { result: await this.db.query('gymkhana', USER_LIST_SQL) });
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'view')
  @Get('user/:id')
  async user(@Param('id', ParseIntPipe) id: number) {
    try {
      const rows = await this.db.query('gymkhana', `${USER_LIST_SQL} WHERE u.id = @id`, { id });
      return rows.length ? ok('User retrieved successfully', { result: rows[0] }) : bad('User not found');
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'edit')
  @Put('assign-role')
  async assignRole(@Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM users WHERE id = @id', { id: b.userid })).length) return bad('User not found');
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM roles WHERE id = @id', { id: b.roleid })).length) return bad('Role not found');
      await this.db.query(
        'gymkhana',
        'UPDATE users SET role_id = @role, updated_at = GETDATE(), updated_by = @by WHERE id = @id',
        { role: b.roleid, by: b.updatedby ?? req.user.userId, id: b.userid },
      );
      return ok('Role assigned successfully');
    } catch (e) {
      return err(e);
    }
  }

  @LoggedIn()
  @Get('user-permissions/:userId')
  async userPermissions(@Param('userId', ParseIntPipe) userId: number, @Req() req: any) {
    try {
      if (!(await this.selfOr(req, userId, 'view'))) return bad('You do not have permission to view another user\'s permissions');
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM users WHERE id = @id', { id: userId })).length) return bad('User not found');
      return ok('Permissions retrieved successfully', { result: await this.perms.getUserPermissions(userId) });
    } catch (e) {
      return err(e);
    }
  }
}
