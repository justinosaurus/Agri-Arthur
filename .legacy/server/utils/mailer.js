const nodemailer = require('nodemailer');
const config = require('../config/env');
let transport = null;
if (config.smtp.host) {
  transport = nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465, auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined });
}
async function sendResetEmail(to, name, link) {
  if (!transport) { // development fallback: no SMTP configured
    console.log(`\n[password reset] SMTP not configured. Reset link for ${to}:\n${link}\n`);
    return;
  }
  await transport.sendMail({
    from: config.smtp.from, to, subject: 'Reset your AgriDistribute password',
    text: `Hi ${name},\n\nUse this link to reset your password (valid for 1 hour):\n${link}\n\nIf you did not request this, you can ignore this email.`
  });
}
module.exports = { sendResetEmail };
