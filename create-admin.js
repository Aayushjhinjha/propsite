const { q, hashPassword } = require('./src/db');
const [email, password] = process.argv.slice(2);
if (!email || !email.includes('@') || !password || password.length < 8) { console.log('Use: node create-admin.js email password (8+ akshar)'); process.exit(1); }
const mail = email.toLowerCase();
if (q.get('SELECT 1 FROM users WHERE email=?', mail)) { console.log('Ye email pehle se hai, koi aur email chuno'); process.exit(1); }
q.run("INSERT INTO users (email, pass_hash, role) VALUES (?,?,'super')", mail, hashPassword(password));
console.log('Naya super admin ban gaya');
