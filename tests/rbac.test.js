const test = require('node:test');
const assert = require('node:assert/strict');
const { ROLES, PERMISSIONS, ROLE_PERMISSIONS } = require('../shared/constants');
const { hasPermission, permissionsOf, requirePermission, requireSameSchool } = require('../shared/rbac');

test('儿童仅资源访问与学习上报', () => {
  assert.equal(hasPermission([ROLES.CHILD], PERMISSIONS.RESOURCE_READ), true);
  assert.equal(hasPermission([ROLES.CHILD], PERMISSIONS.RESOURCE_WRITE), false);
  assert.equal(hasPermission([ROLES.CHILD], PERMISSIONS.RESOURCE_REVIEW), false);
  assert.equal(hasPermission([ROLES.CHILD], PERMISSIONS.ACCOUNT_CREATE), false);
});

test('志愿者可创作/提交/开播，但不能审核', () => {
  assert.equal(hasPermission([ROLES.VOLUNTEER], PERMISSIONS.RESOURCE_WRITE), true);
  assert.equal(hasPermission([ROLES.VOLUNTEER], PERMISSIONS.RESOURCE_SUBMIT), true);
  assert.equal(hasPermission([ROLES.VOLUNTEER], PERMISSIONS.LIVE_START), true);
  assert.equal(hasPermission([ROLES.VOLUNTEER], PERMISSIONS.RESOURCE_REVIEW), false);
});

test('学院管理员可审核但不可创建账号', () => {
  assert.equal(hasPermission([ROLES.SCHOOL_ADMIN], PERMISSIONS.RESOURCE_REVIEW), true);
  assert.equal(hasPermission([ROLES.SCHOOL_ADMIN], PERMISSIONS.USER_REVIEW), true);
  assert.equal(hasPermission([ROLES.SCHOOL_ADMIN], PERMISSIONS.ACCOUNT_CREATE), false);
});

test('平台管理员拥有全部权限点', () => {
  const all = permissionsOf([ROLES.PLATFORM_ADMIN]);
  assert.equal(all.length, Object.keys(PERMISSIONS).length);
  assert.equal(ROLE_PERMISSIONS[ROLES.PLATFORM_ADMIN].length, all.length);
});

test('无权限抛 FORBIDDEN', () => {
  assert.throws(() => requirePermission({ roles: [ROLES.CHILD] }, PERMISSIONS.RESOURCE_REVIEW), /没有权限/);
});

test('跨学院操作抛 CROSS_SCHOOL_FORBIDDEN，平台管理员放行', () => {
  assert.throws(() => requireSameSchool({ roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S1' }, 'S2'), /不能操作其他学校/);
  assert.equal(requireSameSchool({ roles: [ROLES.PLATFORM_ADMIN], schoolId: null }, 'S2'), true);
  assert.equal(requireSameSchool({ roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S1' }, 'S1'), true);
});
