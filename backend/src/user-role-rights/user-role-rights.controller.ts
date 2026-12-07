import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { DbService, type Tx } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { ci } from '../common/dotnet-json.js';
import { LoggedIn, Require } from '../auth/auth.decorators.js';
import { PermissionService } from '../auth/permission.service.js';

const ok = (message: string, extra: object = {}) => ({ isSuccess: true, message, ...extra });
const bad = (message: string) => ({ isSuccess: false, message });
const err = (e: any) => bad('Error: ' + (e?.message ?? e));

type PermRow = { rightid: number; canview?: any; cancreate?: any; canedit?: any; candelete?: any; canapprove?: any; canprint?: any };
const flag = (v: any) => (v ? 1 : 0);

const insertRight = (tx: Tx, roleId: number | null, userId: number | null, r: PermRow) =>
  tx.query(
    `INSERT INTO UserRoleRights (RoleId, UserId, RightId, CanView, CanCreate, CanEdit, CanDelete, CanApprove, CanPrint, CreatedAt, UpdatedAt)
     VALUES (@roleId, @userId, @rightId, @v, @c, @e, @d, @a, @p, GETDATE(), GETDATE())`,
    { roleId, userId, rightId: r.rightid, v: flag(r.canview), c: flag(r.cancreate), e: flag(r.canedit), d: flag(r.candelete), a: flag(r.canapprove), p: flag(r.canprint) },
  );

@Controller('api/UserRoleRights')
export class UserRoleRightsController {
  constructor(private readonly db: DbService, private readonly perms: PermissionService) {}

  @Require('ROLES', 'view')
  @Get('role/:roleId')
  async roleRights(@Param('roleId', ParseIntPipe) roleId: number) {
    try {
      const roles = await this.db.query('gymkhana', 'SELECT role_name FROM roles WHERE id = @id', { id: roleId });
      if (!roles.length) return bad('Role not found');
      const all = await this.db.query('gymkhana', 'SELECT Id, RightName, RightIdentifier FROM Rights WHERE IsActive = 1');
      const mine = await this.db.query('gymkhana', 'SELECT * FROM UserRoleRights WHERE RoleId = @r AND UserId IS NULL', { r: roleId });
      const result = all.map((r) => {
        const x = mine.find((m) => m.RightId === r.Id);
        return {
          rightId: r.Id, rightName: r.RightName, rightIdentifier: r.RightIdentifier, isAssigned: !!x,
          canView: x?.CanView ?? false, canCreate: x?.CanCreate ?? false, canEdit: x?.CanEdit ?? false,
          canDelete: x?.CanDelete ?? false, canApprove: x?.CanApprove ?? false, canPrint: x?.CanPrint ?? false,
        };
      });
      return ok('Role rights retrieved successfully', { roleId, roleName: roles[0].role_name, result });
    } catch (e) {
      return err(e);
    }
  }

  @Require('ROLES', 'edit')
  @Post('assign-role-rights')
  @HttpCode(200)
  async assignRoleRights(@Body() body: any) {
    const b = ci(body);
    try {
      const roles = await this.db.query('gymkhana', 'SELECT role_name FROM roles WHERE id = @id', { id: b.roleid });
      if (!roles.length) return bad('Role not found');
      const rights: PermRow[] = (Array.isArray(b.rights) ? b.rights : []).map(ci) as any;
      if (!rights.length) return bad('Rights list cannot be empty');
      // Replace only the ROLE-level rows. (The old code also wiped every user-specific override
      // in that role, silently removing individual staff exceptions.)
      await this.db.tx('gymkhana', async (tx) => {
        await tx.query('DELETE FROM UserRoleRights WHERE RoleId = @r AND UserId IS NULL', { r: b.roleid });
        for (const r of rights) await insertRight(tx, b.roleid, null, r);
      });
      return ok('Role rights assigned successfully', { roleId: b.roleid, roleName: roles[0].role_name, totalRightsAssigned: rights.length });
    } catch (e) {
      return bad('Error Updating Roles Rights: ' + (e as any)?.message);
    }
  }

  @Require('USER', 'view')
  @Get('user/:userId')
  async userRights(@Param('userId', ParseIntPipe) userId: number) {
    try {
      const users = await this.db.query('gymkhana', 'SELECT name, role_id FROM users WHERE id = @id', { id: userId });
      if (!users.length) return bad('User not found');
      const roles = await this.db.query('gymkhana', 'SELECT role_name FROM roles WHERE id = @id', { id: users[0].role_id });
      const permissions = await this.perms.getUserPermissions(userId);
      const own = (await this.db.query('gymkhana', 'SELECT RightId FROM UserRoleRights WHERE UserId = @id', { id: userId })).map((x) => x.RightId);
      return ok('User rights retrieved successfully', {
        userId, userName: users[0].name, roleId: users[0].role_id, roleName: roles[0]?.role_name,
        result: permissions.map((p) => ({ ...p, isUserSpecific: own.includes(p.rightId) })),
      });
    } catch (e) {
      return err(e);
    }
  }

  /**
   * NEW. Every active right with this person's EFFECTIVE setting (their own override if they have one,
   * otherwise their role's). The old /user/{id} list only held rights the person already had, so an
   * exception could never be added for someone with none.
   */
  @Require('USER', 'view')
  @Get('user/:userId/matrix')
  async userMatrix(@Param('userId', ParseIntPipe) userId: number) {
    try {
      const users = await this.db.query('gymkhana', 'SELECT name, role_id FROM users WHERE id = @id', { id: userId });
      if (!users.length) return bad('User not found');
      const roles = await this.db.query('gymkhana', 'SELECT role_name FROM roles WHERE id = @id', { id: users[0].role_id });
      const all = await this.db.query('gymkhana', 'SELECT Id, RightName, RightIdentifier FROM Rights WHERE IsActive = 1 ORDER BY Id');
      const effective = await this.perms.getUserPermissions(userId);
      const own = (await this.db.query('gymkhana', 'SELECT RightId FROM UserRoleRights WHERE UserId = @id', { id: userId })).map((x) => x.RightId);
      const result = all.map((r) => {
        const e = effective.find((p) => p.rightId === r.Id);
        return {
          rightId: r.Id, rightName: r.RightName, rightIdentifier: r.RightIdentifier, isUserSpecific: own.includes(r.Id),
          canView: e?.canView ?? false, canCreate: e?.canCreate ?? false, canEdit: e?.canEdit ?? false,
          canDelete: e?.canDelete ?? false, canApprove: e?.canApprove ?? false, canPrint: e?.canPrint ?? false,
        };
      });
      return ok('User rights retrieved successfully', { userId, userName: users[0].name, roleId: users[0].role_id, roleName: roles[0]?.role_name, result });
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'edit')
  @Post('assign-user-rights')
  @HttpCode(200)
  async assignUserRights(@Body() body: any) {
    const b = ci(body);
    try {
      const users = await this.db.query('gymkhana', 'SELECT role_id FROM users WHERE id = @id', { id: b.userid });
      if (!users.length) return bad('User not found');
      const rights: PermRow[] = (Array.isArray(b.rights) ? b.rights : []).map(ci) as any;
      await this.db.tx('gymkhana', async (tx) => {
        await tx.query('DELETE FROM UserRoleRights WHERE UserId = @u', { u: b.userid });
        for (const r of rights) await insertRight(tx, users[0].role_id, b.userid, r);
      });
      return ok('User rights assigned successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'edit')
  @Put('update-user-right')
  async updateUserRight(@Body() body: any) {
    const b = ci(body);
    try {
      const users = await this.db.query('gymkhana', 'SELECT role_id FROM users WHERE id = @id', { id: b.userid });
      if (!users.length) return bad('User not found');
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM Rights WHERE Id = @id', { id: b.rightid })).length) return bad('Right not found');
      await this.db.tx('gymkhana', async (tx) => {
        const has = await tx.query('SELECT Id FROM UserRoleRights WHERE UserId = @u AND RightId = @r', { u: b.userid, r: b.rightid });
        if (has.length)
          await tx.query(
            `UPDATE UserRoleRights SET CanView=@v, CanCreate=@c, CanEdit=@e, CanDelete=@d, CanApprove=@a, CanPrint=@p, UpdatedAt=GETDATE()
             WHERE UserId=@u AND RightId=@r`,
            { v: flag(b.canview), c: flag(b.cancreate), e: flag(b.canedit), d: flag(b.candelete), a: flag(b.canapprove), p: flag(b.canprint), u: b.userid, r: b.rightid },
          );
        else await insertRight(tx, users[0].role_id, b.userid, { rightid: b.rightid, canview: b.canview, cancreate: b.cancreate, canedit: b.canedit, candelete: b.candelete, canapprove: b.canapprove, canprint: b.canprint });
      });
      return ok('User right updated successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'edit')
  @Delete('remove-user-right/:userId/:rightId')
  async removeUserRight(@Param('userId', ParseIntPipe) userId: number, @Param('rightId', ParseIntPipe) rightId: number) {
    try {
      const has = await this.db.query('gymkhana', 'SELECT Id FROM UserRoleRights WHERE UserId = @u AND RightId = @r', { u: userId, r: rightId });
      if (!has.length) return bad('User-specific right not found');
      await this.db.query('gymkhana', 'DELETE FROM UserRoleRights WHERE UserId = @u AND RightId = @r', { u: userId, r: rightId });
      return ok('User-specific right removed. User will now use role default.');
    } catch (e) {
      return err(e);
    }
  }

  @LoggedIn()
  @Get('check-permission')
  async check(@Query('userId') userId: string, @Query('rightIdentifier') rightIdentifier: string, @Query('permissionType') permissionType: string) {
    try {
      return {
        isSuccess: true,
        hasPermission: await this.perms.hasPermission(Number(userId), rightIdentifier, permissionType ?? ''),
        userId: Number(userId), rightIdentifier, permissionType,
      };
    } catch (e) {
      return err(e);
    }
  }

  @Require('ROLES', 'edit')
  @Post('copy-role-rights')
  @HttpCode(200)
  async copyRoleRights(@Body() body: any) {
    const b = ci(body);
    try {
      const src = await this.db.query('gymkhana', 'SELECT role_name FROM roles WHERE id = @id', { id: b.sourceroleid });
      if (!src.length) return bad('Source role not found');
      const dst = await this.db.query('gymkhana', 'SELECT role_name FROM roles WHERE id = @id', { id: b.targetroleid });
      if (!dst.length) return bad('Target role not found');
      const rows = await this.db.query('gymkhana', 'SELECT * FROM UserRoleRights WHERE RoleId = @r AND UserId IS NULL', { r: b.sourceroleid });
      if (!rows.length) return bad('Source role has no rights to copy');
      await this.db.tx('gymkhana', async (tx) => {
        await tx.query('DELETE FROM UserRoleRights WHERE RoleId = @r AND UserId IS NULL', { r: b.targetroleid });
        for (const r of rows)
          await insertRight(tx, b.targetroleid, null, { rightid: r.RightId, canview: r.CanView, cancreate: r.CanCreate, canedit: r.CanEdit, candelete: r.CanDelete, canapprove: r.CanApprove, canprint: r.CanPrint });
      });
      return ok(`Rights copied from ${src[0].role_name} to ${dst[0].role_name}`);
    } catch (e) {
      return err(e);
    }
  }

  @Require('ROLES', 'edit')
  @Post('assign-all-rights-to-role')
  @HttpCode(200)
  async allToRole(@Query('roleId', ParseIntPipe) roleId: number) {
    try {
      const roles = await this.db.query('gymkhana', 'SELECT role_name FROM roles WHERE id = @id', { id: roleId });
      if (!roles.length) return bad('Role not found');
      const all = await this.db.query('gymkhana', 'SELECT Id FROM Rights');
      if (!all.length) return bad('No rights found in the system');
      await this.db.tx('gymkhana', async (tx) => {
        await tx.query('DELETE FROM UserRoleRights WHERE RoleId = @r AND UserId IS NULL', { r: roleId });
        for (const r of all) await insertRight(tx, roleId, null, { rightid: r.Id, canview: 1, cancreate: 1, canedit: 1, candelete: 1, canapprove: 1, canprint: 1 });
      });
      return ok('All rights assigned to role successfully', { roleId, roleName: roles[0].role_name, totalRightsAssigned: all.length });
    } catch (e) {
      return err(e);
    }
  }

  @Require('USER', 'edit')
  @Post('assign-all-rights-to-user')
  @HttpCode(200)
  async allToUser(@Query('userId', ParseIntPipe) userId: number) {
    try {
      const users = await this.db.query('gymkhana', 'SELECT name, role_id FROM users WHERE id = @id', { id: userId });
      if (!users.length) return bad('User not found');
      const all = await this.db.query('gymkhana', 'SELECT Id FROM Rights');
      if (!all.length) return bad('No rights found in the system');
      await this.db.tx('gymkhana', async (tx) => {
        await tx.query('DELETE FROM UserRoleRights WHERE UserId = @u', { u: userId });
        for (const r of all) await insertRight(tx, users[0].role_id, userId, { rightid: r.Id, canview: 1, cancreate: 1, canedit: 1, candelete: 1, canapprove: 1, canprint: 1 });
      });
      return ok('All rights assigned to user successfully', { userId, userName: users[0].name, totalRightsAssigned: all.length });
    } catch (e) {
      return err(e);
    }
  }

  // ----- facilities a user may work with -----

  @Require('USER', 'edit')
  @Post('assign-user-facilities')
  @HttpCode(200)
  async assignFacilities(@Body() body: any) {
    const b = ci(body);
    try {
      if (!b.userid || Number(b.userid) <= 0) return BaseResponse.badRequest('UserId is required.');
      const codes: string[] = Array.isArray(b.facilitycodes) ? [...new Set<string>(b.facilitycodes)] : [];
      if (!codes.length) return BaseResponse.badRequest('At least one FacilityCode is required.');
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM users WHERE id = @id', { id: b.userid })).length) return BaseResponse.badRequest('User not found.');
      await this.db.tx('gymkhana', async (tx) => {
        await tx.query('DELETE FROM UserFaclities WHERE UserId = @u', { u: b.userid });
        for (const code of codes)
          await tx.query('INSERT INTO UserFaclities (UserId, FacilityCode, created_at, updated_at) VALUES (@u, @c, GETDATE(), GETDATE())', { u: b.userid, c: code });
      });
      return BaseResponse.success<string>(`Facilities assigned successfully. Total: ${codes.length}`);
    } catch (e) {
      return BaseResponse.error('Failed to assign facilities: ' + (e as any)?.message);
    }
  }

  @Require('USER', 'view')
  @Get('user-facilities')
  async userFacilities(@Query('userId') userId: string) {
    try {
      if (!Number(userId) || Number(userId) <= 0) return BaseResponse.badRequest('UserId is required.');
      const rows = await this.db.query(
        'gymkhana',
        'SELECT Id AS id, UserId AS userId, FacilityCode AS facilityCode, created_at AS createdAt FROM UserFaclities WHERE UserId = @u',
        { u: Number(userId) },
      );
      return BaseResponse.success(rows, `Facilities loaded. Count: ${rows.length}`);
    } catch (e) {
      return BaseResponse.error('Failed to load facilities: ' + (e as any)?.message);
    }
  }

  @Require('USER', 'edit')
  @Delete('remove-user-facility/:id')
  async removeFacility(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM UserFaclities WHERE Id = @id', { id })).length)
        return BaseResponse.notFound('Facility assignment not found.');
      await this.db.query('gymkhana', 'DELETE FROM UserFaclities WHERE Id = @id', { id });
      return BaseResponse.success<string>('Facility assignment removed successfully.');
    } catch (e) {
      return BaseResponse.error('Failed to remove facility assignment: ' + (e as any)?.message);
    }
  }
}
