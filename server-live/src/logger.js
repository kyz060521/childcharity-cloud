/** 结构化日志：JSON 行，stdout 由容器 runtime / Loki 采集（12-Factor：日志当事件流）。 */

function log(level, event, fields = {}) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

module.exports = { log };
