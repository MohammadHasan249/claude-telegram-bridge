const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const path = require('path');
const QueueManager = require('./queue-manager');
const ConversationManager = require('./conversation-manager');

// Load configuration
const CONFIG_PATH = process.env.CONFIG_PATH || path.join(process.env.HOME, '.claude-telegram', 'config.json');
const QUEUE_PATH = process.env.QUEUE_PATH || path.join(process.env.HOME, '.claude-telegram', 'queue.json');
const DB_PATH = process.env.DB_PATH || path.join(process.env.HOME, '.claude-telegram', 'conversations.db');

let config;
try {
  config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
} catch (error) {
  console.error('Error loading config:', error);
  console.error('Please create config file at:', CONFIG_PATH);
  process.exit(1);
}

if (!config.telegramBotToken) {
  console.error('ERROR: telegramBotToken not set in config.json');
  console.error('Please add your bot token from @BotFather to:', CONFIG_PATH);
  process.exit(1);
}

// Initialize bot, queue manager, and conversation manager
const bot = new TelegramBot(config.telegramBotToken, { polling: true });
const queueManager = new QueueManager(QUEUE_PATH);
const conversationManager = new ConversationManager(DB_PATH, config);

console.log('✅ Telegram bot started successfully');
console.log('📁 Queue path:', QUEUE_PATH);
console.log('💾 Database path:', DB_PATH);
console.log('🔐 Allowed chat IDs:', config.allowedChatIds.length > 0 ? config.allowedChatIds : 'None (accepting all)');

// Register bot commands with Telegram (for command menu)
bot.setMyCommands([
  { command: 'start', description: 'Start the bot and show welcome message' },
  { command: 'plan', description: 'Request a plan before implementation' },
  { command: 'new', description: 'Start a new task (preserves history)' },
  { command: 'status', description: 'Show queue statistics' },
  { command: 'pending', description: 'List pending tasks' },
  { command: 'history', description: 'View conversation stats' },
  { command: 'clear', description: 'Clear conversation history' },
  { command: 'compact', description: 'Manually trigger compaction' },
  { command: 'help', description: 'Get help and usage examples' }
]).then(() => {
  console.log('📋 Bot commands registered with Telegram');
}).catch(err => {
  console.error('Failed to register commands:', err.message);
});

// Schedule periodic cleanup (daily)
setInterval(() => {
  console.log('🧹 Running conversation cleanup...');
  conversationManager.cleanup();
}, 24 * 60 * 60 * 1000);

// Helper to check if user is allowed
function isAllowedUser(chatId) {
  if (!config.allowedChatIds || config.allowedChatIds.length === 0) {
    return true; // If no allowlist, accept all
  }
  return config.allowedChatIds.includes(chatId);
}

// Command: /new - Start new task/context
bot.onText(/\/new/, (msg) => {
  const chatId = msg.chat.id;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized');
    return;
  }

  // Clear current task ID but keep conversation history
  conversationManager.startNewTask(chatId, null);

  bot.sendMessage(chatId, '🆕 Ready for a new task! Your conversation history is preserved, but you can now start a separate task.');
});

// Command: /plan - Queue a task in plan mode
bot.onText(/\/plan\s+(.+)/s, (msg, match) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const username = msg.from.username || msg.from.first_name;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized');
    return;
  }

  const taskMessage = match[1].trim();

  // Queue the task in plan mode
  const task = queueManager.addTask(taskMessage, chatId, userId, username, { planMode: true });

  // Store user message in conversation with task tracking
  conversationManager.addMessage(
    chatId,
    'user',
    taskMessage,
    task.id,
    userId,
    username
  );

  // Set as current task
  conversationManager.startNewTask(chatId, task.id);

  console.log('📋 Plan mode task queued:', {
    id: task.id,
    from: username,
    message: taskMessage.substring(0, 50)
  });

  bot.sendMessage(chatId,
    '📋 *Plan Mode Task Queued*\n\n' +
    `ID: \`${task.id.substring(0, 8)}\`\n` +
    `Status: Planning\n\n` +
    'Claude Code will create a plan and ask for your approval before implementing.',
    { parse_mode: 'Markdown' }
  );
});

// Command: /start
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized. Your chat ID: ' + chatId);
    return;
  }

  bot.sendMessage(chatId,
    '🤖 *Telegram ↔ Claude Code Bot*\n\n' +
    'Send me any message and I\'ll queue it for Claude Code to process.\n\n' +
    '*Commands:*\n' +
    '/start - Show this message\n' +
    '/plan - Request a plan before implementation\n' +
    '/new - Start new task (preserves history)\n' +
    '/history - View conversation stats\n' +
    '/clear - Clear conversation history\n' +
    '/compact - Manually trigger compaction\n' +
    '/status - Show queue statistics\n' +
    '/pending - List pending tasks\n' +
    '/help - Get help\n\n' +
    'Your chat ID: `' + chatId + '`',
    { parse_mode: 'Markdown' }
  );
});

// Command: /status
bot.onText(/\/status/, (msg) => {
  const chatId = msg.chat.id;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized');
    return;
  }

  const stats = queueManager.getTaskStats();
  bot.sendMessage(chatId,
    '📊 *Queue Statistics*\n\n' +
    `Total: ${stats.total}\n` +
    `⏳ Pending: ${stats.pending}\n` +
    `⚙️ Processing: ${stats.processing}\n` +
    `✅ Completed: ${stats.completed}`,
    { parse_mode: 'Markdown' }
  );
});

// Command: /pending
bot.onText(/\/pending/, (msg) => {
  const chatId = msg.chat.id;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized');
    return;
  }

  const pending = queueManager.getPendingTasks();

  if (pending.length === 0) {
    bot.sendMessage(chatId, '✅ No pending tasks');
    return;
  }

  let message = '⏳ *Pending Tasks:*\n\n';
  pending.forEach((task, index) => {
    const preview = task.message.length > 50
      ? task.message.substring(0, 50) + '...'
      : task.message;
    message += `${index + 1}. \`${task.id.substring(0, 8)}\` - ${preview}\n`;
  });

  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
});

// Command: /history - Show conversation stats
bot.onText(/\/history/, (msg) => {
  const chatId = msg.chat.id;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized');
    return;
  }

  const conv = conversationManager.getConversation(chatId);

  if (!conv) {
    bot.sendMessage(chatId, '📭 No conversation history');
    return;
  }

  const recentMessages = conversationManager.getRecentMessages(chatId, 3);

  let message = `📊 *Conversation Stats*\n\n`;
  message += `Total messages: ${conv.total_messages}\n`;
  message += `Summarized: ${conv.summarized_count} messages\n`;
  message += `Recent: ${recentMessages.length} messages\n`;
  message += `Has summary: ${conv.summary ? 'Yes' : 'No'}\n`;
  if (conv.summary) {
    message += `Tokens saved: ~${conv.tokens_saved}\n\n`;
    message += `*Summary:*\n${conv.summary}\n\n`;
  }

  if (conv.current_task_id) {
    message += `Current task: ${conv.current_task_id.substring(0, 8)}...\n\n`;
  }

  message += `*Recent messages:*\n`;
  recentMessages.forEach(m => {
    const preview = m.content.substring(0, 60) + (m.content.length > 60 ? '...' : '');
    message += `${m.role === 'user' ? '👤' : '🤖'} ${preview}\n`;
  });

  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
});

// Command: /clear - Clear conversation history
bot.onText(/\/clear/, (msg) => {
  const chatId = msg.chat.id;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized');
    return;
  }

  conversationManager.clearConversation(chatId);
  bot.sendMessage(chatId, '🗑️ Conversation history cleared');
});

// Command: /compact - Manually trigger compaction
bot.onText(/\/compact/, (msg) => {
  const chatId = msg.chat.id;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized');
    return;
  }

  conversationManager.queueCompactionTask(chatId);
  bot.sendMessage(chatId, '🗜️ Compaction queued');
});

// Command: /help
bot.onText(/\/help/, (msg) => {
  const chatId = msg.chat.id;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId, '❌ Unauthorized');
    return;
  }

  bot.sendMessage(chatId,
    '📖 *How to Use*\n\n' +
    '1. Send me a message with your task\n' +
    '2. I\'ll queue it for Claude Code\n' +
    '3. Claude Code processes it (manually or via watcher)\n' +
    '4. You receive the result here\n\n' +
    '*Plan Mode:*\n' +
    '• Use `/plan <task>` to get a plan before implementation\n' +
    '• Or prefix message with `plan:` (e.g., "plan: add auth")\n' +
    '• Claude will create a plan and ask for approval\n' +
    '• Reply "yes" to approve or "no" to reject\n\n' +
    '*Examples:*\n' +
    '• "Review auth.ts for security issues"\n' +
    '• "/plan Add user authentication"\n' +
    '• "plan: Refactor the database module"\n\n' +
    '*Conversation Features:*\n' +
    '• I remember your last 3 messages\n' +
    '• Older messages are auto-summarized\n' +
    '• Use /new to start a fresh task\n' +
    '• Use /history to view conversation stats\n' +
    '• Use /clear to reset everything\n\n' +
    'Visit: https://github.com/anthropics/claude-code',
    { parse_mode: 'Markdown' }
  );
});

// Approval keywords for plan mode
const APPROVAL_KEYWORDS = ['yes', 'approve', 'approved', 'go', 'do it', 'proceed', 'ok', 'okay', 'sure', 'yep', 'y'];
const REJECTION_KEYWORDS = ['no', 'reject', 'rejected', 'cancel', 'stop', 'nope', 'n', 'abort'];

// Handle all text messages (task submissions)
bot.on('message', (msg) => {
  // Skip if it's a command
  if (msg.text && msg.text.startsWith('/')) {
    return;
  }

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const username = msg.from.username || msg.from.first_name;

  if (!isAllowedUser(chatId)) {
    bot.sendMessage(chatId,
      '❌ *Unauthorized*\n\n' +
      'Your chat ID: `' + chatId + '`\n\n' +
      'Ask the bot owner to add your chat ID to the allowlist in config.json',
      { parse_mode: 'Markdown' }
    );
    return;
  }

  const messageText = msg.text.trim();
  const lowerMessage = messageText.toLowerCase();

  // Check if there's a task awaiting approval
  const awaitingTask = queueManager.getAwaitingApprovalTask(chatId);
  if (awaitingTask) {
    // Check for approval
    if (APPROVAL_KEYWORDS.includes(lowerMessage)) {
      queueManager.updatePlanStatus(awaitingTask.id, 'approved');
      // Reset status to pending so watcher picks it up again
      queueManager.updateTaskStatus(awaitingTask.id, 'pending');

      console.log('✅ Plan approved:', {
        id: awaitingTask.id,
        from: username
      });

      bot.sendMessage(chatId,
        '✅ *Plan Approved*\n\n' +
        `Task \`${awaitingTask.id.substring(0, 8)}\` will now be implemented.`,
        { parse_mode: 'Markdown' }
      );
      return;
    }

    // Check for rejection
    if (REJECTION_KEYWORDS.includes(lowerMessage)) {
      queueManager.updatePlanStatus(awaitingTask.id, 'rejected');
      queueManager.updateTaskStatus(awaitingTask.id, 'completed', 'Plan rejected by user');

      console.log('❌ Plan rejected:', {
        id: awaitingTask.id,
        from: username
      });

      bot.sendMessage(chatId,
        '❌ *Plan Rejected*\n\n' +
        `Task \`${awaitingTask.id.substring(0, 8)}\` has been cancelled.`,
        { parse_mode: 'Markdown' }
      );
      return;
    }
  }

  // Check for plan: prefix
  let planMode = false;
  let taskMessage = messageText;

  if (lowerMessage.startsWith('plan:')) {
    planMode = true;
    taskMessage = messageText.substring(5).trim();
  } else if (lowerMessage.startsWith('plan ')) {
    planMode = true;
    taskMessage = messageText.substring(5).trim();
  }

  // Queue the task
  const task = queueManager.addTask(taskMessage, chatId, userId, username, { planMode });

  // Store user message in conversation with task tracking
  conversationManager.addMessage(
    chatId,
    'user',
    taskMessage,
    task.id,
    userId,
    username
  );

  // Set as current task
  conversationManager.startNewTask(chatId, task.id);

  if (planMode) {
    console.log('📋 Plan mode task queued:', {
      id: task.id,
      from: username,
      message: taskMessage.substring(0, 50)
    });

    bot.sendMessage(chatId,
      '📋 *Plan Mode Task Queued*\n\n' +
      `ID: \`${task.id.substring(0, 8)}\`\n` +
      `Status: Planning\n\n` +
      'Claude Code will create a plan and ask for your approval before implementing.',
      { parse_mode: 'Markdown' }
    );
  } else {
    console.log('📥 New task queued:', {
      id: task.id,
      from: username,
      message: task.message.substring(0, 50)
    });

    bot.sendMessage(chatId,
      '✅ *Task Queued*\n\n' +
      `ID: \`${task.id.substring(0, 8)}\`\n` +
      `Status: Pending\n\n` +
      'Claude Code will process this task and send the result here.',
      { parse_mode: 'Markdown' }
    );
  }
});

// Handle polling errors
bot.on('polling_error', (error) => {
  console.error('Polling error:', error);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down bot...');
  bot.stopPolling();
  conversationManager.close();
  console.log('💾 Database connection closed');
  process.exit(0);
});
