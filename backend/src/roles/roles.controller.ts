import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Req } from '@nestjs/common';
import { DbService } from '../database/db.service.js';
import { blank, ci } from '../common/dotnet-json.js';
import { LoggedIn, Require } from '../auth/auth.decorators.js';

const ok = (message: string, extra: object = {}) => ({ isSuccess: true, message, ...extra });
const bad = (message: string) => ({ isSuccess: false, message });
const err = (e: any) => bad('Error: ' + (e?.message ?? e));

const ROLE_SQL = `SELECT id, role_name AS roleName, application_id AS applicationId, is_active AS isActive, created_at AS createdAt FROM roles`;

@Controller('api/Roles')
export class RolesController {
  constructor(private readonly db: DbService) {}

  // Role names are needed by the user screens, so any signed-in user may read the list.
  @LoggedIn()
  @Get('list')
  async list() {
    try {
      return ok('Roles retrieved successfully', {
        result: await this.db.query('gymkhana', `${ROLE_SQL} WHERE ISNULL(is_deleted, 0) <> 1`),
      });
    } catch (e) {
      return err(e);
    }
  }

  @LoggedIn()
  @Get(':id/users')
  async users(@Param('id', ParseIntPipe) id: number) {
    try {
      const roles = await this.db.query('gymkhana', 'SELECT role_name FROM roles WHERE id = @id', { id });
      if (!roles.length) return bad('Role not found');
      const result = await this.db.query(
        'gymkhana',
        'SELECT id, name, email, created_at AS createdAt FROM users WHERE role_id = @id',
        { id },
      );
      return ok('Users retrieved successfully', { roleName: roles[0].role_name, result });
    } catch (e) {
      return err(e);
    }
  }

  @LoggedIn()
  @Get(':id')
  async byId(@Param('id', ParseIntPipe) id: number) {
    try {
      const rows = await this.db.query('gymkhana', `${ROLE_SQL} WHERE id = @id AND ISNULL(is_deleted, 0) <> 1`, { id });
      return rows.length ? ok('Role retrieved successfully', { result: rows[0] }) : bad('Role not found');
    } catch (e) {
      return err(e);
    }
  }

  @Require('ROLES', 'create')
  @Post('create')
  @HttpCode(200)
  async create(@Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      if (blank(b.rolename)) return bad('Role name is required');
      const dup = await this.db.query(
        'gymkhana',
        'SELECT 1 x FROM roles WHERE LOWER(role_name) = LOWER(@n) AND ISNULL(is_deleted, 0) <> 1',
        { n: String(b.rolename) },
      );
      if (dup.length) return bad('Role name already exists');
      const rows = await this.db.query(
        'gymkhana',
        `INSERT INTO roles (role_name, application_id, is_active, is_deleted, created_at, created_by)
         OUTPUT INSERTED.id AS id VALUES (@n, @app, 1, 0, GETDATE(), @by)`,
        { n: String(b.rolename), app: b.applicationid ?? null, by: b.createdby ?? req.user.userId },
      );
      return ok('Role created successfully', { roleId: rows[0].id });
    } catch (e) {
      return err(e);
    }
  }

  @Require('ROLES', 'edit')
  @Put('update/:id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    const b = ci(body);
    try {
      const cur = await this.db.query('gymkhana', 'SELECT 1 x FROM roles WHERE id = @id AND ISNULL(is_deleted, 0) <> 1', { id });
      if (!cur.length) return bad('Role not found');
      const sets: string[] = [];
      const p: Record<string, any> = { id };
      if (!blank(b.rolename)) {
        const dup = await this.db.query(
          'gymkhana',
          'SELECT 1 x FROM roles WHERE LOWER(role_name) = LOWER(@n) AND id <> @id AND ISNULL(is_deleted, 0) <> 1',
          { n: String(b.rolename), id },
        );
        if (dup.length) return bad('Role name already exists');
        sets.push('role_name = @n'); p.n = String(b.rolename);
      }
      if (b.applicationid != null) { sets.push('application_id = @app'); p.app = b.applicationid; }
      if (b.isactive != null) { sets.push('is_active = @act'); p.act = b.isactive ? 1 : 0; }
      sets.push('updated_at = GETDATE()');
      await this.db.query('gymkhana', `UPDATE roles SET ${sets.join(', ')} WHERE id = @id`, p);
      return ok('Role updated successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('ROLES', 'delete')
  @Delete('delete/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      const cur = await this.db.query('gymkhana', 'SELECT 1 x FROM roles WHERE id = @id AND ISNULL(is_deleted, 0) <> 1', { id });
      if (!cur.length) return bad('Role not found');
      if ((await this.db.query('gymkhana', 'SELECT 1 x FROM users WHERE role_id = @id', { id })).length)
        return bad('Cannot delete role. Users are assigned to this role.');
      await this.db.query('gymkhana', 'UPDATE roles SET is_deleted = 1, updated_at = GETDATE() WHERE id = @id', { id });
      return ok('Role deleted successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('ROLES', 'edit')
  @Put('toggle-status/:id')
  async toggle(@Param('id', ParseIntPipe) id: number) {
    try {
      const rows = await this.db.query('gymkhana', 'SELECT is_active FROM roles WHERE id = @id AND ISNULL(is_deleted, 0) <> 1', { id });
      if (!rows.length) return bad('Role not found');
      const next = !rows[0].is_active; // null (never set) behaves as "not active", as in the old system
      await this.db.query('gymkhana', 'UPDATE roles SET is_active = @a, updated_at = GETDATE() WHERE id = @id', { a: next ? 1 : 0, id });
      return ok(next ? 'Role activated' : 'Role deactivated');
    } catch (e) {
      return err(e);
    }
  }
}
