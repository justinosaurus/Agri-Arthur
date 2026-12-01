// Secure first-administrator setup (no public admin registration)  ->  npm run create-admin
const readline = require('readline');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
require('dotenv').config();

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let muted = false;
rl._writeToOutput = function (s) { if (!muted || s.includes('\n')) rl.output.write(s); else rl.output.write('*'); };
const ask = (q, hide) => new Promise((res) => { muted = false; rl.question(q, (a) => { muted = false; if (hide) rl.output.write('\n'); res(a.trim()); }); muted = !!hide; });

(async () => {
  const conn = await mysql.createConnection({ host: process.env.DB_HOST || '127.0.0.1', port: parseInt(process.env.DB_PORT, 10) || 3306, user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME || 'agri_distribution' });
  const [[{ c }]] = await conn.query(`SELECT COUNT(*) c FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='Administrator'`);
  if (c > 0 && process.argv[2] !== '--force') { console.log('An administrator already exists. Use the Users page to add more, or run with --force.'); process.exit(0); }
  // Non-interactive mode (CI / deployment): ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD environment variables.
  const env = process.env, auto = env.ADMIN_NAME && env.ADMIN_EMAIL && env.ADMIN_PASSWORD;
  const name = auto ? env.ADMIN_NAME : await ask('Administrator full name: ');
  const email = (auto ? env.ADMIN_EMAIL : await ask('Email: ')).toLowerCase();
  const pw = auto ? env.ADMIN_PASSWORD : await ask('Password (min 8, letters + numbers): ', true);
  const pw2 = auto ? env.ADMIN_PASSWORD : await ask('Confirm password: ', true);
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('Enter a valid name and email.');
  if (pw.length < 8 || pw.length > 72 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new Error('Password must be 8-72 characters with letters and numbers.');
  if (pw !== pw2) throw new Error('Passwords do not match.');
  const [[role]] = await conn.query("SELECT id FROM roles WHERE name='Administrator'");
  await conn.execute('INSERT INTO users (role_id,name,email,password_hash) VALUES (?,?,?,?)', [role.id, name, email, await bcrypt.hash(pw, 12)]);
  console.log(`\nAdministrator ${email} created. Start the app with: npm start`);
  rl.close(); await conn.end();
})().catch((e) => { console.error('\n' + (e.code === 'ER_DUP_ENTRY' ? 'That email already exists.' : e.message)); process.exit(1); });
