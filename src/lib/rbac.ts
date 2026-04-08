// ============================================================================
// AgentGuard — RBAC (Role-Based Access Control)
// Enterprise role definitions and permission enforcement.
//
// Roles: admin, operator, viewer
// Permissions: fine-grained per role
// ============================================================================

import { hashSync, compareSync } from 'bcryptjs';
import { logger } from './logger';

export type UserRole = 'admin' | 'operator' | 'viewer';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

/** Fine-grained permission actions */
export type Permission =
  | 'dashboard:read'      // View dashboard pages
  | 'decisions:read'      // View decision feed & audit log
  | 'decisions:export'    // Export decision data
  | 'agents:read'         // View agents
  | 'agents:manage'       // Register, suspend, delete agents
  | 'policies:read'       // View policies
  | 'policies:write'      // Create, toggle, delete policies
  | 'approvals:read'      // View pending approvals
  | 'approvals:manage'    // Approve/deny escalated actions
  | 'settings:read'       // View system settings
  | 'settings:write'      // Modify system settings
  | 'audit:read'          // View audit trail
  | 'admin:access';       // Full system access

/** Role → Permission matrix */
const ROLE_PERMISSIONS: Record<UserRole, Set<Permission>> = {
  admin: new Set([
    'dashboard:read',
    'decisions:read',
    'decisions:export',
    'agents:read',
    'agents:manage',
    'policies:read',
    'policies:write',
    'approvals:read',
    'approvals:manage',
    'settings:read',
    'settings:write',
    'audit:read',
    'admin:access',
  ]),
  operator: new Set([
    'dashboard:read',
    'decisions:read',
    'decisions:export',
    'agents:read',
    'policies:read',
    'approvals:read',
    'approvals:manage',
    'audit:read',
  ]),
  viewer: new Set([
    'dashboard:read',
    'decisions:read',
    'agents:read',
    'policies:read',
    'approvals:read',
    'settings:read',
  ]),
};

/** Check if a role has a specific permission */
export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

/** Get all permissions for a role */
export function getPermissions(role: UserRole): Permission[] {
  return Array.from(ROLE_PERMISSIONS[role] || []);
}

/** Role display metadata */
export function getRoleDisplay(role: UserRole) {
  switch (role) {
    case 'admin':
      return { label: 'Admin', color: 'var(--deny)', bg: 'var(--deny-dim)' };
    case 'operator':
      return { label: 'Operator', color: 'var(--info)', bg: 'var(--info-dim)' };
    case 'viewer':
      return { label: 'Viewer', color: 'var(--text-muted)', bg: 'var(--bg-card)' };
  }
}

// ============================================================================
// User Store
// ============================================================================

/**
 * Load users from AGENTGUARD_USERS env or create defaults.
 * Format: email:password:role,email:password:role,...
 */
function loadUsers(): UserRecord[] {
  const usersEnv = process.env.AGENTGUARD_USERS || '';

  if (usersEnv) {
    return usersEnv.split(',').map((entry, i) => {
      const [email, password, role] = entry.trim().split(':');
      return {
        id: `user-${i + 1}`,
        email: email || 'admin@agentguard.io',
        name: email?.split('@')[0] || 'Admin',
        password_hash: hashSync(password || 'admin', 10),
        role: (role as UserRole) || 'admin',
        created_at: new Date().toISOString(),
      };
    });
  }

  // Default users
  return [
    {
      id: 'user-1',
      email: 'admin@agentguard.io',
      name: 'Admin',
      password_hash: hashSync(process.env.ADMIN_PASSWORD || 'agentguard2026', 10),
      role: 'admin' as UserRole,
      created_at: new Date().toISOString(),
    },
    {
      id: 'user-2',
      email: 'operator@agentguard.io',
      name: 'Operator',
      password_hash: hashSync('operator2026', 10),
      role: 'operator' as UserRole,
      created_at: new Date().toISOString(),
    },
    {
      id: 'user-3',
      email: 'viewer@agentguard.io',
      name: 'Viewer',
      password_hash: hashSync('viewer2026', 10),
      role: 'viewer' as UserRole,
      created_at: new Date().toISOString(),
    },
  ];
}

// Singleton
const globalUsers = globalThis as unknown as { __agUsers?: UserRecord[] };
if (!globalUsers.__agUsers) {
  globalUsers.__agUsers = loadUsers();
  logger.info('RBAC initialized', { userCount: globalUsers.__agUsers.length });
}
export const users: UserRecord[] = globalUsers.__agUsers;

export function findUserByEmail(email: string): UserRecord | undefined {
  return users.find(u => u.email.toLowerCase() === email.toLowerCase());
}

export function validateCredentials(email: string, password: string): UserRecord | null {
  const user = findUserByEmail(email);
  if (!user) return null;
  if (!compareSync(password, user.password_hash)) return null;
  return user;
}
