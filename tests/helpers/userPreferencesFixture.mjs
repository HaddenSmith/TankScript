import { createRequire } from 'node:module';
import { readMongoUri } from '../../backend/mongoConfig.js';

const name = process.env.TANKSCRIPT_DB_NAME;
if (!/^tankscript_test_[a-z0-9_]{1,22}$/.test(name ?? '')) throw Error('A test database is required.');
const [email, action] = process.argv.slice(2);
if (!email?.endsWith('@example.test')) throw Error('A test account is required.');
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient } = require('mongodb');
const client = new MongoClient(await readMongoUri(process.env.TANKSCRIPT_DB_CONFIG));
try {
  await client.connect();
  const users = client.db(name).collection('users');
  if (action === 'category') await users.updateOne({ email }, { $set: { 'preferences.futureFixture': { keep: true } } });
  else if (action === 'null') await users.updateOne({ email }, { $set: { preferences: null } });
  else throw Error('Unsupported test action.');
} finally { await client.close(); }
