const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

class ConversationManager {
  constructor(dbPath, config) {
    this.config = config;
    this.dbPath = path.resolve(dbPath.replace('~', process.env.HOME));

    // Ensure directory exists
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Open database
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL'); // Better concurrency
    this.initTables();
  }

  initTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS conversations (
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

      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chat_id INTEGER NOT NULL,
        task_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        FOREIGN KEY (chat_id) REFERENCES conversations(chat_id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON messages(chat_id);
      CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(chat_id, timestamp DESC);
    `);
  }

  addMessage(chatId, role, content, taskId, userId, username) {
    const timestamp = new Date().toISOString();

    // Begin transaction
    const transaction = this.db.transaction(() => {
      // Ensure conversation exists
      const conv = this.db.prepare('SELECT * FROM conversations WHERE chat_id = ?').get(chatId);

      if (!conv) {
        this.db.prepare(`
          INSERT INTO conversations (chat_id, user_id, username, created_at, last_message_at, current_task_id, total_messages)
          VALUES (?, ?, ?, ?, ?, ?, 1)
        `).run(chatId, userId, username, timestamp, timestamp, taskId);
      } else {
        this.db.prepare(`
          UPDATE conversations
          SET last_message_at = ?, total_messages = total_messages + 1, current_task_id = ?
          WHERE chat_id = ?
        `).run(timestamp, taskId, chatId);
      }

      // Insert message
      this.db.prepare(`
        INSERT INTO messages (chat_id, task_id, timestamp, role, content)
        VALUES (?, ?, ?, ?, ?)
      `).run(chatId, taskId, timestamp, role, content);
    });

    transaction();
  }

  getContextForPrompt(chatId) {
    const conv = this.db.prepare('SELECT * FROM conversations WHERE chat_id = ?').get(chatId);
    if (!conv) return '';

    let context = '';

    // Include summary if exists
    if (conv.summary) {
      context += '## Previous Conversation Summary:\n';
      context += conv.summary + '\n\n';
    }

    // Include last 3 messages
    const recentCount = this.config.conversationHistory?.recentMessageCount || 3;
    const messages = this.db.prepare(`
      SELECT * FROM messages
      WHERE chat_id = ?
      ORDER BY timestamp DESC
      LIMIT ?
    `).all(chatId, recentCount).reverse();

    if (messages.length > 0) {
      context += '## Recent Messages:\n';
      messages.forEach(msg => {
        const icon = msg.role === 'user' ? '👤' : '🤖';
        context += `${icon} **${msg.role}**: ${msg.content}\n\n`;
      });
    }

    return context;
  }

  startNewTask(chatId, taskId) {
    this.db.prepare('UPDATE conversations SET current_task_id = ? WHERE chat_id = ?').run(taskId, chatId);
  }

  getCurrentTaskId(chatId) {
    const conv = this.db.prepare('SELECT current_task_id FROM conversations WHERE chat_id = ?').get(chatId);
    return conv?.current_task_id || null;
  }

  getConversation(chatId) {
    return this.db.prepare('SELECT * FROM conversations WHERE chat_id = ?').get(chatId);
  }

  getRecentMessages(chatId, limit = 3) {
    return this.db.prepare(`
      SELECT * FROM messages WHERE chat_id = ? ORDER BY timestamp DESC LIMIT ?
    `).all(chatId, limit).reverse();
  }

  clearConversation(chatId) {
    const transaction = this.db.transaction(() => {
      this.db.prepare('DELETE FROM messages WHERE chat_id = ?').run(chatId);
      this.db.prepare(`
        UPDATE conversations
        SET summary = NULL, summarized_count = 0, total_messages = 0, tokens_saved = 0, current_task_id = NULL
        WHERE chat_id = ?
      `).run(chatId);
    });
    transaction();
  }

  cleanup() {
    const maxAge = this.config.conversationHistory?.maxMessageAge || 30;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - maxAge);

    const result = this.db.prepare('DELETE FROM conversations WHERE last_message_at < ?').run(cutoff.toISOString());
    if (result.changes > 0) {
      console.log(`Cleaned up ${result.changes} old conversations`);
    }
  }

  close() {
    this.db.close();
  }
}

module.exports = ConversationManager;
