const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Configuration
const CONFIG_DIR = path.join(require('os').homedir(), '.claude-telegram');
const QUEUE_FILE = path.join(CONFIG_DIR, 'queue.json');
const DB_FILE = path.join(CONFIG_DIR, 'conversations.db');
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Database connection
let db;
try {
  db = new Database(DB_FILE);
  console.log('Connected to SQLite database');
} catch (error) {
  console.error('Failed to connect to database:', error);
}

// Helper functions
function readQueue() {
  try {
    if (!fs.existsSync(QUEUE_FILE)) {
      return [];
    }
    const data = fs.readFileSync(QUEUE_FILE, 'utf8');
    const parsed = JSON.parse(data);
    // Extract tasks array from { tasks: [] } format
    return Array.isArray(parsed) ? parsed : (parsed.tasks || []);
  } catch (error) {
    console.error('Error reading queue:', error);
    return [];
  }
}

function writeQueue(queue) {
  try {
    // Write in the format { tasks: [] } to match queue file structure
    const queueData = { tasks: queue };
    fs.writeFileSync(QUEUE_FILE, JSON.stringify(queueData, null, 2));
    // Broadcast to all WebSocket clients
    broadcastQueueUpdate();
    return true;
  } catch (error) {
    console.error('Error writing queue:', error);
    return false;
  }
}

function broadcastQueueUpdate() {
  const queue = readQueue();
  const message = JSON.stringify({ type: 'queue_update', data: queue });
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

// WebSocket connection
wss.on('connection', (ws) => {
  console.log('New WebSocket client connected');

  // Send current queue state to new client
  const queue = readQueue();
  ws.send(JSON.stringify({ type: 'queue_update', data: queue }));

  ws.on('close', () => {
    console.log('WebSocket client disconnected');
  });
});

// Watch queue file for changes
fs.watchFile(QUEUE_FILE, (curr, prev) => {
  if (curr.mtime !== prev.mtime) {
    broadcastQueueUpdate();
  }
});

// API Routes

// Get all tasks
app.get('/api/tasks', (req, res) => {
  const queue = readQueue();
  res.json(queue);
});

// Get task by ID
app.get('/api/tasks/:id', (req, res) => {
  const queue = readQueue();
  const task = queue.find(t => t.id === req.params.id);
  if (task) {
    res.json(task);
  } else {
    res.status(404).json({ error: 'Task not found' });
  }
});

// Create new task
app.post('/api/tasks', (req, res) => {
  const { message, chatId = 0, userId = 0, username = 'dashboard' } = req.body;

  if (!message) {
    return res.status(400).json({ error: 'Message is required' });
  }

  const queue = readQueue();
  const newTask = {
    id: uuidv4(),
    timestamp: new Date().toISOString(),
    message,
    status: 'pending',
    chatId,
    userId,
    username,
    result: null,
    updatedAt: new Date().toISOString()
  };

  queue.push(newTask);

  if (writeQueue(queue)) {
    res.status(201).json(newTask);
  } else {
    res.status(500).json({ error: 'Failed to create task' });
  }
});

// Update task status
app.patch('/api/tasks/:id', (req, res) => {
  const { status, result } = req.body;
  const queue = readQueue();
  const taskIndex = queue.findIndex(t => t.id === req.params.id);

  if (taskIndex === -1) {
    return res.status(404).json({ error: 'Task not found' });
  }

  if (status) {
    queue[taskIndex].status = status;
  }
  if (result !== undefined) {
    queue[taskIndex].result = result;
  }
  queue[taskIndex].updatedAt = new Date().toISOString();

  if (writeQueue(queue)) {
    res.json(queue[taskIndex]);
  } else {
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// Delete task
app.delete('/api/tasks/:id', (req, res) => {
  const queue = readQueue();
  const taskIndex = queue.findIndex(t => t.id === req.params.id);

  if (taskIndex === -1) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const deletedTask = queue.splice(taskIndex, 1)[0];

  if (writeQueue(queue)) {
    res.json(deletedTask);
  } else {
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// Get queue statistics
app.get('/api/stats', (req, res) => {
  const queue = readQueue();
  const stats = {
    total: queue.length,
    pending: queue.filter(t => t.status === 'pending').length,
    processing: queue.filter(t => t.status === 'processing').length,
    completed: queue.filter(t => t.status === 'completed').length
  };
  res.json(stats);
});

// Get conversation history for a user
app.get('/api/conversations/:userId', (req, res) => {
  if (!db) {
    return res.status(500).json({ error: 'Database not available' });
  }

  try {
    const conversation = db.prepare(`
      SELECT * FROM conversations WHERE user_id = ?
    `).get(req.params.userId);

    const messages = db.prepare(`
      SELECT m.* FROM messages m
      JOIN conversations c ON c.chat_id = m.chat_id
      WHERE c.user_id = ?
      ORDER BY m.timestamp DESC LIMIT 20
    `).all(req.params.userId);

    res.json({ conversation, messages });
  } catch (error) {
    console.error('Error fetching conversation:', error);
    res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});

// Get full history: conversation stats + messages grouped by task
app.get('/api/history', (req, res) => {
  if (!db) {
    return res.status(500).json({ error: 'Database not available' });
  }

  try {
    const conversations = db.prepare(`SELECT * FROM conversations ORDER BY last_message_at DESC`).all();

    const messages = db.prepare(`
      SELECT * FROM messages ORDER BY timestamp ASC
    `).all();

    // Group messages by task_id
    const taskMap = {};
    for (const msg of messages) {
      if (!taskMap[msg.task_id]) taskMap[msg.task_id] = [];
      taskMap[msg.task_id].push(msg);
    }

    // Build task threads sorted by most recent first
    const threads = Object.entries(taskMap).map(([taskId, msgs]) => ({
      taskId,
      startedAt: msgs[0]?.timestamp,
      lastAt: msgs[msgs.length - 1]?.timestamp,
      chatId: msgs[0]?.chat_id,
      messages: msgs
    })).sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));

    res.json({ conversations, threads });
  } catch (error) {
    console.error('Error fetching history:', error);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    queueFile: fs.existsSync(QUEUE_FILE),
    dbFile: fs.existsSync(DB_FILE)
  });
});

// Start server
server.listen(PORT, () => {
  console.log(`🚀 Dashboard server running on http://localhost:${PORT}`);
  console.log(`📊 Queue file: ${QUEUE_FILE}`);
  console.log(`💾 Database: ${DB_FILE}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, closing server...');
  server.close(() => {
    if (db) {
      db.close();
    }
    process.exit(0);
  });
});
