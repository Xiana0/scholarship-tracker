// Fictional demo accounts, created only when DEMO_MODE=true and the users table is empty.
// The password is public on purpose (see README): these accounts exist for demos and tests, never for real people.
const auth = require('./auth');
const store = require('./store');
const { log } = require('./logger');

const DEMO_PASSWORD = 'Demo-Pass-2026';
const DEMO_USERS = [
  { username: 'student1',  displayName: 'Ana Reyes',      role: 'student' },
  { username: 'student2',  displayName: 'Ben Cruz',       role: 'student' },
  { username: 'staff1',    displayName: 'Maria Santos',   role: 'staff' },
  { username: 'reviewer1', displayName: 'Dr. Lim',        role: 'reviewer' },
  { username: 'reviewer2', displayName: 'Prof. Tan',      role: 'reviewer' },
];

function seedDemoUsers() {
  if (store.countUsers() > 0) return 0;
  const passwordHash = auth.hashPassword(DEMO_PASSWORD);
  for (const u of DEMO_USERS) store.createUser({ ...u, passwordHash });
  log('demo_users_created', { count: DEMO_USERS.length });
  return DEMO_USERS.length;
}
module.exports = { seedDemoUsers, DEMO_PASSWORD, DEMO_USERS };
