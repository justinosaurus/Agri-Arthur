const { run } = require('../config/db');
async function logActivity(req, action, details, userId, conn) {
  try {
    const uid = userId !== undefined ? userId : (req && req.user ? req.user.id : null);
    await run('INSERT INTO activity_logs (user_id, action, details, ip_address) VALUES (?,?,?,?)',
      [uid, action, String(details || '').slice(0, 500), req && req.ip ? String(req.ip).slice(0, 64) : null], conn);
  } catch (e) { console.error('[activity] failed to log:', e.message); }
}
module.exports = { logActivity };
