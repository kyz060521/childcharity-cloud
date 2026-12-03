/** 配置全部来自环境变量，生产缺密钥直接拒绝启动（云原生 12-Factor 配置外置）。 */

const REQUIRED_IN_PROD = ['SFU_SECRET', 'INTERNAL_SECRET'];

function load() {
  const env = process.env.APP_ENV || 'development';
  const cfg = {
    env,
    port: Number(process.env.PORT || 8080),
    sfuSecret: process.env.SFU_SECRET || '',
    internalSecret: process.env.INTERNAL_SECRET || '',
    adminToken: process.env.SFU_ADMIN_TOKEN || '',
    gatewayUrl: process.env.GATEWAY_URL || '',
    stunUrls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',').filter(Boolean),
    turnUrl: process.env.TURN_URL || '',
    turnUser: process.env.TURN_USER || '',
    turnPass: process.env.TURN_PASS || '',
    maxRooms: Number(process.env.MAX_ROOMS || 200),
    maxViewersPerRoom: Number(process.env.MAX_VIEWERS_PER_ROOM || 200),
    idleRoomMs: Number(process.env.IDLE_ROOM_MS || 30 * 60 * 1000),
  };
  if (env === 'production') {
    const missing = REQUIRED_IN_PROD.filter((k) => !process.env[k]);
    if (missing.length) throw new Error(`missing required env in production: ${missing.join(', ')}`);
  }
  return cfg;
}

const config = load();

module.exports = { config };
