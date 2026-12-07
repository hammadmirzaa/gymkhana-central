import { Injectable } from '@nestjs/common';
import { DbService } from '../database/db.service.js';
import type { Action } from './auth.decorators.js';

export interface UserPermission {
  rightId: number;
  rightName: string;
  rightIdentifier: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
  canPrint: boolean;
}

const COL: Record<Action, keyof UserPermission> = {
  view: 'canView',
  create: 'canCreate',
  edit: 'canEdit',
  delete: 'canDelete',
  approve: 'canApprove',
  print: 'canPrint',
};

const SELECT = `r.Id AS rightId, r.RightName AS rightName, r.RightIdentifier AS rightIdentifier,
  rr.CanView AS canView, rr.CanCreate AS canCreate, rr.CanEdit AS canEdit,
  rr.CanDelete AS canDelete, rr.CanApprove AS canApprove, rr.CanPrint AS canPrint`;

/** Port of the old PermissionService. A user-specific right overrides the role's right. */
@Injectable()
export class PermissionService {
  constructor(private readonly db: DbService) {}

  async getUserPermissions(userId: number): Promise<UserPermission[]> {
    const users = await this.db.query('gymkhana', 'SELECT role_id FROM users WHERE id = @id', { id: userId });
    if (!users.length) return [];
    const roleId = users[0].role_id;
    const roleLevel: UserPermission[] = await this.db.query(
      'gymkhana',
      `SELECT ${SELECT} FROM UserRoleRights rr JOIN Rights r ON r.Id = rr.RightId
        WHERE rr.RoleId = @roleId AND rr.UserId IS NULL AND r.IsActive = 1`,
      { roleId },
    );
    const userLevel: UserPermission[] = await this.db.query(
      'gymkhana',
      `SELECT ${SELECT} FROM UserRoleRights rr JOIN Rights r ON r.Id = rr.RightId
        WHERE rr.UserId = @userId AND r.IsActive = 1`,
      { userId },
    );
    const merged = [...roleLevel];
    for (const u of userLevel) {
      const i = merged.findIndex((x) => x.rightId === u.rightId);
      if (i >= 0) merged[i] = u;
      else merged.push(u);
    }
    return merged;
  }

  /** For routes that decide the needed action by what the request does (e.g. create vs update). Super Admin always passes. */
  async can(user: { userId: number; roleName?: string | null }, right: string, action: Action): Promise<boolean> {
    return user.roleName === 'Super Admin' || (await this.hasPermission(user.userId, right, action));
  }

  async hasPermission(userId: number, rightIdentifier: string, action: string): Promise<boolean> {
    const col = COL[String(action).toLowerCase() as Action];
    if (!col) return false;
    const users = await this.db.query('gymkhana', 'SELECT role_id FROM users WHERE id = @id', { id: userId });
    if (!users.length) return false;
    const own = await this.db.query(
      'gymkhana',
      `SELECT TOP 1 rr.* FROM UserRoleRights rr JOIN Rights r ON r.Id = rr.RightId
        WHERE rr.UserId = @userId AND r.RightIdentifier = @ident AND r.IsActive = 1`,
      { userId, ident: rightIdentifier },
    );
    if (own.length) return !!own[0][col.replace('can', 'Can')];
    const role = await this.db.query(
      'gymkhana',
      `SELECT TOP 1 rr.* FROM UserRoleRights rr JOIN Rights r ON r.Id = rr.RightId
        WHERE rr.RoleId = @roleId AND rr.UserId IS NULL AND r.RightIdentifier = @ident AND r.IsActive = 1`,
      { roleId: users[0].role_id, ident: rightIdentifier },
    );
    return role.length ? !!role[0][col.replace('can', 'Can')] : false;
  }
}
