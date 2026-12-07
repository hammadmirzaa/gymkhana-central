import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
/** No login required (login endpoint, health check, swagger). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export type Action = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'print';
export const REQUIRE = 'requireRight';
/**
 * The caller must hold this right (a RightIdentifier from the Rights table) with this action.
 * Same model the old dashboard menus already used: user-specific rights override role rights.
 */
export const Require = (right: string, action: Action = 'view') => SetMetadata(REQUIRE, { right, action });

/** Signals that the route is open to any logged-in user (no specific right needed). */
export const LoggedIn = () => SetMetadata(REQUIRE, null);

export interface AuthUser {
  userId: number;
  email: string;
  roleId: number | null;
  roleName: string | null;
}

/** Class decorator for controllers that share one right across all their routes (the verb picks the action). */
export const RIGHT_OF = 'rightOf';
export const RightFor = (right: string) => SetMetadata(RIGHT_OF, right);
export const ACTION_OF = 'actionOf';
/** Method decorator: which action of the class's right this route needs. */
export const Act = (action: Action) => SetMetadata(ACTION_OF, action);
