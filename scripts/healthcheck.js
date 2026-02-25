#!/usr/bin/env node
/**
 * healthcheck.js
 * Monitors PM2 processes and restarts any that are down or stuck.
 * Also triggers clear-stuck-tasks if too many pending tasks accumulate.
 * Run via cron every 5 minutes.
 */

const { execSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const LOG_PATH   = path.join(os.homedir(), '.claude-telegram', 'logs', 'healthcheck.log');
const QUEUE_PATH = path.join(os.homedir(), '.claude-telegram', 'queue.json');
const LOCK_PATH  = path.join(os.homedir(), '.claude-telegram', 'watcher.lock');
const WATCHER_LOG = path.join(os.homedir(), '.claude-telegram', 'logs', 'watcher.log');
const CLEANUP_SCRIPT = path.join(__dirname, 'clear-stuck-tasks.js');

// PM2 processes to monitor
const WATCHED_PROCESSES = ['telegram-bot', 'watcher', 'mcp-server'];

// Alert if pending tasks exceed this threshold
const PENDING_TASK_ALERT = 5;

// Restart watcher if stuck "Already processing" for more than this many minutes
const STUCK_PROCESSING_MINUTES = 10;

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.appendFileSync(LOG_PATH, line + '\n');
  } catch {}
}

function getPm2Status() {
  try {
    const out = execSync('pm2 jlist', { encoding: 'utf8' });
    return JSON.parse(out);
  } catch (e) {
    log(`ERROR getting PM2 status: ${e.message}`);
    return [];
  }
}

function restartProcess(name) {
  log(`Restarting PM2 process: ${name}`);
  try {
    execSync(`pm2 restart ${name}`, { encoding: 'utf8' });
    log(`Successfully restarted: ${name}`);
    return true;
  } catch (e) {
    log(`ERROR restarting ${name}: ${e.message}`);
    return false;
  }
}

function checkStaleWatcherLock() {
  if (!fs.existsSync(LOCK_PATH)) return;
  try {
    const pid = parseInt(fs.readFileSync(LOCK_PATH, 'utf8').trim(), 10);
    if (!pid) return;
    // Check if PID is alive
    try {
      process.kill(pid, 0); // Signal 0 = check existence only
    } catch {
      log(`Stale watcher lock detected (PID ${pid} not running). Removing lock.`);
      fs.unlinkSync(LOCK_PATH);
    }
  } catch (e) {
    log(`ERROR checking watcher lock: ${e.message}`);
  }
}

function checkQueueHealth() {
  if (!fs.existsSync(QUEUE_PATH)) return;
  try {
    const data = JSON.parse(fs.readFileSync(QUEUE_PATH, 'utf8'));
    const tasks = data.tasks || [];
    const pending = tasks.filter(t => t.status === 'pending').length;
    const processing = tasks.filter(t => t.status === 'processing').length;

    if (pending >= PENDING_TASK_ALERT) {
      log(`WARNING: ${pending} pending tasks in queue. Running cleanup...`);
      spawnSync(process.execPath, [CLEANUP_SCRIPT], { stdio: 'inherit' });
    }

    if (processing > 0) {
      log(`INFO: ${processing} task(s) currently processing.`);
    }
  } catch (e) {
    log(`ERROR checking queue health: ${e.message}`);
  }
}

// Check if watcher is stuck in "Already processing" loop
function checkWatcherStuck() {
  if (!fs.existsSync(WATCHER_LOG)) return false;
  try {
    // Read last 100 lines of watcher log
    const content = fs.readFileSync(WATCHER_LOG, 'utf8');
    const lines = content.trim().split('\n').slice(-100);

    // Look for consecutive "Already processing" messages
    let consecutiveStuck = 0;
    let firstStuckTime = null;

    for (const line of lines) {
      if (line.includes('Already processing, skipping this cycle')) {
        consecutiveStuck++;
        if (!firstStuckTime) {
          const match = line.match(/\[(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\]/);
          if (match) firstStuckTime = new Date(match[1]);
        }
      } else if (line.includes('Processing task') || line.includes('processed successfully')) {
        // Reset if we see actual processing
        consecutiveStuck = 0;
        firstStuckTime = null;
      }
    }

    // If stuck for too long, restart watcher
    if (consecutiveStuck >= 10 && firstStuckTime) {
      const stuckMinutes = (Date.now() - firstStuckTime.getTime()) / 60000;
      if (stuckMinutes >= STUCK_PROCESSING_MINUTES) {
        log(`ALERT: Watcher stuck in 'Already processing' for ${Math.round(stuckMinutes)} minutes. Restarting...`);
        return true;
      }
    }
  } catch (e) {
    log(`ERROR checking watcher stuck state: ${e.message}`);
  }
  return false;
}

function main() {
  log('--- Health check started ---');

  // 1. Check PM2 processes
  const pm2List = getPm2Status();
  let restarted = 0;

  for (const name of WATCHED_PROCESSES) {
    const proc = pm2List.find(p => p.name === name);
    if (!proc) {
      log(`WARN: Process '${name}' not found in PM2. Attempting to start via ecosystem...`);
      try {
        execSync(`pm2 start ${path.join(os.homedir(), 'Desktop/Projects/telegram-claude-integration/ecosystem.config.js')} --only ${name}`, { encoding: 'utf8' });
        log(`Started: ${name}`);
        restarted++;
      } catch (e) {
        log(`ERROR starting ${name}: ${e.message}`);
      }
      continue;
    }

    const status = proc.pm2_env?.status;
    const restarts = proc.pm2_env?.restart_time || 0;
    const memMB = Math.round((proc.monit?.memory || 0) / 1024 / 1024);

    log(`${name}: status=${status}, restarts=${restarts}, mem=${memMB}MB`);

    if (status === 'stopped' || status === 'errored') {
      log(`ALERT: ${name} is ${status}. Restarting...`);
      if (restartProcess(name)) restarted++;
    }
  }

  // 2. Check for stale watcher lock
  checkStaleWatcherLock();

  // 3. Check if watcher is stuck in "Already processing" loop
  if (checkWatcherStuck()) {
    if (restartProcess('watcher')) restarted++;
  }

  // 4. Check queue for stuck/accumulated tasks
  checkQueueHealth();

  if (restarted > 0) {
    log(`Health check complete. Restarted ${restarted} process(es).`);
  } else {
    log('Health check complete. All processes healthy.');
  }
}

main();
