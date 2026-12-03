/** RBAC 判定：权限点并集，角色来自用户档案。 */

const { PERMISSIONS, ROLES, ROLE_PERMISSIONS } = require('./constants');
const { fail } = require('./errors');

function permissionsOf(roles) {
  const set = new Set();
  (roles || []).forEach((role) => (ROLE_PERMISSIONS[role] || []).forEach((p) => set.add(p)));
  return Array.from(set);
}

function hasPermission(roles, permission) {
  return permissionsOf(roles).includes(permission);
}

function requirePermission(ctx, permission) {
  if (!hasPermission(ctx.roles, permission)) throw fail('FORBIDDEN');
  return ctx;
}

/** 学校维度隔离：学院管理员只能审核/管理本学院资源 */
function requireSameSchool(ctx, schoolId) {
  if (ctx.roles.includes(ROLES.PLATFORM_ADMIN)) return true;
  if (!schoolId || !ctx.schoolId || schoolId !== ctx.schoolId) throw fail('CROSS_SCHOOL_FORBIDDEN');
  return true;
}

function isApprovedVolunteer(user) {
  return user && user.roles && user.roles.includes(ROLES.VOLUNTEER) && user.status === 'active';
}

module.exports = { hasPermission, isApprovedVolunteer, PERMISSIONS, permissionsOf, requirePermission, requireSameSchool, ROLES };
