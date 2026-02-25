#!/usr/bin/env node
/**
 * clear-stuck-tasks.js
 * Clears tasks that have been stuck in 'pending' or 'processing' state too long.
 * Run via cron every 5 minutes.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const QUEUE_PATH = path.join(os.homedir(), '.claude-telegram', 'queue.json');
const LOG_PATH = path.join(os.homedir(), '.claude-telegram', 'logs', 'cleanup.log');

// How long before a task is considered stuck
const PENDING_TIMEOUT_MS   = 10 * 60 * 1000; // 10 minutes
const PROCESSING_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.appendFileSync(LOG_PATH, line + '\n');
  } catch {}
}

function readQueue() {
  if (!fs.existsSync(QUEUE_PATH)) return { tasks: [] };
  try {
    return JSON.parse(fs.readFileSync(QUEUE_PATH, 'utf8'));
  } catch (e) {
    log(`ERROR reading queue: ${e.message}`);
    return { tasks: [] };
  }
}

function writeQueue(data) {
  fs.writeFileSync(QUEUE_PATH, JSON.stringify(data, null, 2));
}

function main() {
  const data = readQueue();
  const tasks = data.tasks || [];
  const now = Date.now();
  let cleared = 0;

  const remaining = tasks.filter(task => {
    const age = now - new Date(task.timestamp).getTime();
    const updatedAge = task.updatedAt ? now - new Date(task.updatedAt).getTime() : age;

    if (task.status === 'pending' && age > PENDING_TIMEOUT_MS) {
      log(`Clearing stuck PENDING task ${task.id} (age: ${Math.round(age / 60000)}min) - "${String(task.message).slice(0, 60)}"`);
      cleared++;
      return false;
    }

    if (task.status === 'processing' && updatedAge > PROCESSING_TIMEOUT_MS) {
      log(`Clearing stuck PROCESSING task ${task.id} (age: ${Math.round(updatedAge / 60000)}min) - "${String(task.message).slice(0, 60)}"`);
      cleared++;
      return false;
    }

    return true;
  });

  if (cleared > 0) {
    writeQueue({ ...data, tasks: remaining });
    log(`Cleared ${cleared} stuck task(s). Remaining: ${remaining.length}`);
  }
}

main();
