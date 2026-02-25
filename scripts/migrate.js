#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const configPath = path.join(process.env.HOME, '.claude-telegram', 'config.json');
const dbPath = path.join(process.env.HOME, '.claude-telegram', 'conversations.db');

console.log('🚀 Starting migration...\n');

// Add conversation history config
let config;
try {
  config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
} catch (error) {
  console.error('❌ Error loading config:', error);
  console.error('Please ensure config.json exists at:', configPath);
  process.exit(1);
}

if (!config.conversationHistory) {
  config.conversationHistory = {
    enabled: true,
    recentMessageCount: 3,          // Keep last 3 messages verbatim
    compactionTrigger: 10,          // Summarize at 10 messages
    summarizeBatchSize: 7,          // Summarize oldest 7 at once
    maxMessageAge: 30,              // Days
    summaryMaxTokens: 200           // Target token count
  };

  config.database = {
    path: dbPath
  };

  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  console.log('✅ Config updated with conversation history settings');
} else {
  console.log('ℹ️  Conversation history already configured');
}

// Initialize SQLite database
if (!fs.existsSync(dbPath)) {
  console.log('Creating SQLite database...');

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE conversations (
      chat_id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_message_at TEXT NOT NULL,
      summary TEXT,
      summarized_count INTEGER DEFAULT 0,
      current_task_id TEXT,
      total_messages INTEGER DEFAULT 0,
      last_compaction_at TEXT,
      tokens_saved INTEGER DEFAULT 0
    );

    CREATE TABLE messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL,
      task_id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      FOREIGN KEY (chat_id) REFERENCES conversations(chat_id) ON DELETE CASCADE
    );

    CREATE INDEX idx_messages_chat_id ON messages(chat_id);
    CREATE INDEX idx_messages_timestamp ON messages(chat_id, timestamp DESC);
  `);

  db.close();

  // Set permissions
  fs.chmodSync(dbPath, 0o600);

  console.log('✅ SQLite database created and initialized');
} else {
  console.log('ℹ️  Database already exists');
}

console.log('\n🎉 Migration complete!');
console.log(`📊 Database location: ${dbPath}`);
console.log(`📝 Config location: ${configPath}`);
console.log('\n📋 Next steps:');
console.log('1. Restart services: pm2 restart all');
console.log('2. Test by sending a message via Telegram');
console.log('3. Check database: sqlite3 ~/.claude-telegram/conversations.db "SELECT * FROM conversations;"');
