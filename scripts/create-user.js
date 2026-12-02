// Creates a user account:   node scripts/create-user.js <username> <student|staff|reviewer> "<Display Name>" [password]
// If you leave the password out, a random one is generated and shown once.
const crypto = require('crypto');
const auth = require('../server/auth');
const store = require('../server/store');

const [username, role, displayName, given] = process.argv.slice(2);
const roles = ['student', 'staff', 'reviewer'];
if (!username || !roles.includes(role) || !displayName) {
  console.log('Usage: node scripts/create-user.js <username> <student|staff|reviewer> "<Display Name>" [password]');
  process.exit(1);
}
if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) { console.log('Username must be 3-32 characters: letters, numbers, dot, dash or underscore.'); process.exit(1); }
if (displayName.length > 80) { console.log('Display name must be 80 characters or fewer.'); process.exit(1); }
const password = given || crypto.randomBytes(9).toString('base64url');
const problem = auth.passwordProblem(password);
if (problem) { console.log(problem); process.exit(1); }
if (store.getUserByUsername(username)) { console.log(`The username "${username}" already exists.`); process.exit(1); }

store.createUser({ username, displayName, role, passwordHash: auth.hashPassword(password) });
console.log(`Created ${role} "${username}" (${displayName}).`);
if (!given) console.log(`Password (shown once, save it now): ${password}`);
