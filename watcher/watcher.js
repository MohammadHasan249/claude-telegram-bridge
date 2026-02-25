const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const chokidar = require('chokidar');

// Configuration
const QUEUE_PATH = process.env.QUEUE_PATH || path.join(process.env.HOME, '.claude-telegram', 'queue.json');
const CONFIG_PATH = process.env.CONFIG_PATH || path.join(process.env.HOME, '.claude-telegram', 'config.json');
const DB_PATH = process.env.DB_PATH || path.join(process.env.HOME, '.claude-telegram', 'conversations.db');
const LOG_DIR = path.join(process.env.HOME, '.claude-telegram', 'logs');
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL || '30000', 10); // 30 seconds
const LOCK_FILE = path.join(process.env.HOME, '.claude-telegram', 'watcher.lock');
const TASK_TIMEOUT_MS = parseInt(process.env.TASK_TIMEOUT || '300000', 10); // 5 minutes max per task
// Run Claude from the telegram-claude-integration project directory so MCP config is loaded
const WORKING_DIR = process.env.WORKING_DIR || path.join(__dirname, '..');

// Load config
let config;
try {
  config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
} catch (error) {
  console.error('Error loading config:', error);
  config = { conversationHistory: { enabled: true } };
}

// Ensure log directory exists
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

// Logging
function log(message, level = 'INFO') {
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] [${level}] ${message}`;
  console.log(logMessage);

  // Also write to log file
  const logFile = path.join(LOG_DIR, 'watcher.log');
  fs.appendFileSync(logFile, logMessage + '\n');
}

// Lock file management (prevent multiple instances)
function acquireLock() {
  if (fs.existsSync(LOCK_FILE)) {
    try {
      const lockData = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
      const pid = lockData.pid;

      // Check if process is still running
      try {
        process.kill(pid, 0); // Signal 0 checks if process exists
        log(`Another watcher instance is already running (PID: ${pid})`, 'ERROR');
        return false;
      } catch (e) {
        // Process doesn't exist, remove stale lock
        log('Removing stale lock file', 'WARN');
        fs.unlinkSync(LOCK_FILE);
      }
    } catch (e) {
      log('Error reading lock file, removing it', 'WARN');
      fs.unlinkSync(LOCK_FILE);
    }
  }

  // Create lock file
  fs.writeFileSync(LOCK_FILE, JSON.stringify({
    pid: process.pid,
    startedAt: new Date().toISOString()
  }));

  return true;
}

function releaseLock() {
  if (fs.existsSync(LOCK_FILE)) {
    fs.unlinkSync(LOCK_FILE);
    log('Lock file released');
  }
}

// Read queue
function readQueue() {
  try {
    if (!fs.existsSync(QUEUE_PATH)) {
      return { tasks: [] };
    }
    const data = fs.readFileSync(QUEUE_PATH, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    log(`Error reading queue: ${error.message}`, 'ERROR');
    return { tasks: [] };
  }
}

// Sanitize message for shell (prevent command injection)
function sanitizeMessage(message) {
  // Basic sanitization - for production use a proper library
  return message.replace(/[`$()]/g, '');
}

// Process a task with Claude Code (with timeout)
function processTask(task) {
  return new Promise((resolve, reject) => {
    // Skip internal tasks (e.g., old compaction tasks still in queue)
    if (task.type === 'internal_compaction') {
      log(`Skipping internal compaction task ${task.id}`, 'DEBUG');
      // Remove it from queue
      const queue = readQueue();
      queue.tasks = queue.tasks.filter(t => t.id !== task.id);
      fs.writeFileSync(QUEUE_PATH, JSON.stringify(queue, null, 2));
      resolve({ success: true, skipped: true });
      return;
    }

    // Determine if this is a plan mode task
    const isPlanMode = task.planMode && task.planStatus === 'planning';
    const isApprovedPlan = task.planMode && task.planStatus === 'approved';

    log(`Processing task ${task.id.substring(0, 8)} from ${task.username}${isPlanMode ? ' [PLAN MODE]' : ''}${isApprovedPlan ? ' [IMPLEMENTING APPROVED PLAN]' : ''}`);

    // Build conversation context for normal tasks
    let conversationContext = '';
    if (fs.existsSync(DB_PATH)) {
      try {
        const ConversationManager = require('../telegram-bot/conversation-manager');
        const conversationManager = new ConversationManager(DB_PATH, config);
        conversationContext = conversationManager.getContextForPrompt(task.chatId);
        conversationManager.close();
      } catch (error) {
        log(`Error loading conversation context: ${error.message}`, 'WARN');
      }
    }

    // Construct the prompt for Claude Code
    let prompt = '';

    if (isPlanMode) {
      prompt = `Create a plan for this Telegram task from ${task.username}:\n\n${sanitizeMessage(task.message)}\n\nTask ID: ${task.id}\n\n`;
      if (conversationContext) {
        prompt += conversationContext + '\n\n';
      }
      prompt += 'IMPORTANT: You are in plan mode. Explore the codebase, create a detailed implementation plan, then use the telegram_submit_plan tool to send your plan for user approval. Do NOT make any code changes - only plan and submit for approval.';
    } else if (isApprovedPlan) {
      prompt = `Implement the approved plan for this Telegram task from ${task.username}:\n\n${sanitizeMessage(task.message)}\n\nTask ID: ${task.id}\n\n`;
      if (task.planContent) {
        prompt += `## Approved Plan:\n${task.planContent}\n\n`;
      }
      if (conversationContext) {
        prompt += conversationContext + '\n\n';
      }
      prompt += 'The user has approved the plan. Proceed with implementation. Use telegram_mark_processing, telegram_send_response, and telegram_complete_task tools to manage this task.';
    } else {
      prompt = `Process this Telegram task from ${task.username}:\n\n${sanitizeMessage(task.message)}\n\nTask ID: ${task.id}\n\n`;
      if (conversationContext) {
        prompt += conversationContext + '\n\n';
      }
      prompt += 'Use the telegram_mark_processing, telegram_send_response, and telegram_complete_task tools to manage this task.';
    }

    // Build Claude arguments
    const claudeArgs = [
      '--dangerously-skip-permissions',
      '--setting-sources', 'user,local'
    ];

    // Add plan mode flag if this is a plan mode task (not yet approved)
    if (isPlanMode) {
      claudeArgs.push('--plan');
    }

    // Spawn Claude Code with prompt via stdin (more reliable for multi-line input)
    const claude = spawn('claude', claudeArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      cwd: WORKING_DIR,
      env: { ...process.env }
    });

    let stdout = '';
    let stderr = '';
    let finished = false;

    // Timeout handler - kill Claude if it takes too long
    const timeoutId = setTimeout(() => {
      if (!finished) {
        log(`Task ${task.id.substring(0, 8)} TIMEOUT after ${TASK_TIMEOUT_MS / 1000}s - killing process`, 'ERROR');
        claude.kill('SIGKILL');
        reject(new Error(`Task timed out after ${TASK_TIMEOUT_MS / 1000} seconds`));
      }
    }, TASK_TIMEOUT_MS);

    // Write prompt to stdin and close it
    claude.stdin.write(prompt + '\n');
    claude.stdin.end();

    claude.stdout.on('data', (data) => {
      stdout += data.toString();
      process.stdout.write(data); // Echo to console
    });

    claude.stderr.on('data', (data) => {
      stderr += data.toString();
      process.stderr.write(data); // Echo to console
    });

    claude.on('close', (code) => {
      finished = true;
      clearTimeout(timeoutId);
      if (code === 0) {
        log(`Task ${task.id.substring(0, 8)} processed successfully`);
        resolve({ success: true, output: stdout });
      } else {
        log(`Task ${task.id.substring(0, 8)} failed with code ${code}`, 'ERROR');
        reject(new Error(`Claude Code exited with code ${code}`));
      }
    });

    claude.on('error', (error) => {
      finished = true;
      clearTimeout(timeoutId);
      log(`Error spawning Claude Code: ${error.message}`, 'ERROR');
      reject(error);
    });
  });
}

// Main processing loop
let isProcessing = false;

async function checkAndProcessQueue() {
  if (isProcessing) {
    log('Already processing, skipping this cycle', 'DEBUG');
    return;
  }

  try {
    isProcessing = true;

    const queue = readQueue();
    // Get pending tasks, but skip those awaiting plan approval
    const pendingTasks = queue.tasks.filter(task =>
      task.status === 'pending' && task.planStatus !== 'awaiting_approval'
    );

    if (pendingTasks.length === 0) {
      log('No pending tasks', 'DEBUG');
      return;
    }

    log(`Found ${pendingTasks.length} pending task(s)`);

    // Process tasks one at a time
    for (const task of pendingTasks) {
      try {
        await processTask(task);
      } catch (error) {
        log(`Failed to process task ${task.id}: ${error.message}`, 'ERROR');
        // Continue with next task even if this one failed
      }
    }
  } catch (error) {
    log(`Error in processing loop: ${error.message}`, 'ERROR');
  } finally {
    isProcessing = false;
  }
}

// Main function
async function main() {
  log('🚀 Telegram-Claude Watcher starting...');

  // Acquire lock
  if (!acquireLock()) {
    process.exit(1);
  }

  log(`📁 Queue path: ${QUEUE_PATH}`);
  log(`📂 Working directory: ${WORKING_DIR}`);
  log(`⏱️  Poll interval: ${POLL_INTERVAL}ms`);

  // Set up file watcher for real-time detection
  const watcher = chokidar.watch(QUEUE_PATH, {
    persistent: true,
    ignoreInitial: true,
  });

  watcher.on('change', () => {
    log('Queue file changed, checking for tasks...', 'DEBUG');
    checkAndProcessQueue();
  });

  // Also poll periodically as backup
  setInterval(() => {
    log('Periodic check...', 'DEBUG');
    checkAndProcessQueue();
  }, POLL_INTERVAL);

  // Initial check
  checkAndProcessQueue();

  log('✅ Watcher is now running');
  log('Press Ctrl+C to stop');
}

// Graceful shutdown
process.on('SIGINT', () => {
  log('👋 Shutting down watcher...');
  releaseLock();
  process.exit(0);
});

process.on('SIGTERM', () => {
  log('👋 Shutting down watcher...');
  releaseLock();
  process.exit(0);
});

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  log(`Uncaught exception: ${error.message}`, 'ERROR');
  log(error.stack, 'ERROR');
  releaseLock();
  process.exit(1);
});

// Start
main().catch((error) => {
  log(`Fatal error: ${error.message}`, 'ERROR');
  releaseLock();
  process.exit(1);
});
