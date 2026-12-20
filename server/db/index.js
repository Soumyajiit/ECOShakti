const mongoose = require('mongoose');
const { MongoStore } = require('./mongoStore');

async function createStore(config) {
  if (config.mongoUri) {
    try {
      await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
      console.log('[db] Connected to MongoDB.');
      return new MongoStore();
    } catch (err) {
      console.warn(`[db] MongoDB connection failed (${err.message}); falling back to local SQLite store.`);
    }
  }
  const { SqliteStore } = require('./sqliteStore');
  const store = new SqliteStore(config.sqlitePath);
  console.log(`[db] Using local SQLite store (${config.sqlitePath}).`);
  return store;
}

module.exports = { createStore };
