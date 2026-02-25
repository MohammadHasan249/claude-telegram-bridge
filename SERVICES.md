# Service Management Guide

This document explains how to manage the Telegram-Claude integration services using PM2.

## Services Overview

This project runs three background services:

1. **telegram-bot** - Telegram bot that receives messages and queues tasks
2. **mcp-server** - MCP server for Claude Code integration
3. **watcher** - Watches the queue and spawns Claude Code instances

## Quick Start with PM2

### Starting All Services

```bash
pm2 start ecosystem.config.js
```

Or restart if already running:
```bash
pm2 restart ecosystem.config.js
```

### Checking Status

```bash
pm2 list
```

Shows all services with their status, CPU, memory usage, and restart count.

For detailed information:
```bash
pm2 show <service-name>  # e.g., pm2 show telegram-bot
```

### Viewing Logs

```bash
# View all logs in real-time
pm2 logs

# View specific service logs
pm2 logs telegram-bot
pm2 logs mcp-server
pm2 logs watcher

# View last N lines
pm2 logs --lines 100

# View logs without streaming
pm2 logs --nostream
```

Logs are also saved to [.logs/](.logs/) directory with separate files for stdout and stderr.

### Stopping Services

```bash
# Stop all services
pm2 stop all

# Stop specific service
pm2 stop telegram-bot
```

### Restarting Services

```bash
# Restart all services
pm2 restart all

# Restart specific service
pm2 restart telegram-bot

# Restart with zero-downtime (reload)
pm2 reload all
```

### Deleting Services from PM2

```bash
# Remove all services from PM2
pm2 delete all

# Remove specific service
pm2 delete telegram-bot
```

## PM2 Dashboard

View real-time monitoring dashboard:
```bash
pm2 monit
```

This shows CPU, memory, and logs for all services in a nice terminal UI.

## Auto-Start on System Boot

To have PM2 and all services start automatically when your system boots:

### 1. Save Current PM2 Process List

```bash
pm2 save
```

This saves the current running services to be restored on boot.

### 2. Setup Startup Script

Run this command to get the platform-specific startup command:
```bash
pm2 startup
```

PM2 will output a command that you need to copy and run with sudo. For example:
```bash
# Example output (your command will differ based on your system):
sudo env PATH=$PATH:/usr/local/bin pm2 startup systemd -u $USER --hp $HOME
```

### 3. Verify

Restart your system and check if services are running:
```bash
pm2 list
```

### Disabling Auto-Start

To remove PM2 from startup:
```bash
pm2 unstartup
```

## Service Details

### Auto-Restart Behavior

PM2 automatically restarts services if they crash. Configuration in [ecosystem.config.js](ecosystem.config.js):
- Auto-restart: enabled
- Memory limit: 200MB per service
- Minimum uptime: 5s (for mcp-server)
- Max restarts: 10 in quick succession (for mcp-server)

### Log Files

Logs are stored in [.logs/](.logs/) directory:
- `telegram-bot-out.log` / `telegram-bot-error.log` - Bot activity
- `mcp-server-out.log` / `mcp-server-error.log` - MCP server activity
- `watcher-out.log` / `watcher-error.log` - Task processing

PM2 automatically handles log rotation.

## Troubleshooting

### Services won't start

1. Check PM2 logs:
```bash
pm2 logs
```

2. Check if the build is up to date:
```bash
cd mcp-server && npm run build
```

3. Verify the ecosystem config:
```bash
pm2 start ecosystem.config.js
```

### Watcher keeps restarting

The watcher has a lock file mechanism. If it crashes, remove the stale lock:
```bash
rm -f ~/.claude-telegram/watcher.lock
pm2 restart watcher
```

### MCP Server exits immediately

The MCP server is stdio-based and exits after handling requests. PM2 will restart it when needed. This is normal behavior.

### Check Resource Usage

```bash
pm2 monit  # Real-time monitoring
pm2 list   # Current status
```

### Reset Everything

If things get weird, you can reset all PM2 processes:
```bash
pm2 delete all
pm2 start ecosystem.config.js
pm2 save
```

## Advanced PM2 Commands

### View Process Information
```bash
pm2 info <service-name>
```

### Flush Logs
```bash
pm2 flush  # Clear all logs
```

### Update PM2
```bash
pm2 update  # Update in-memory PM2 daemon
```

### Watch Mode (auto-restart on file changes)
```bash
pm2 start ecosystem.config.js --watch
```

### Environment Variables

Environment variables can be set in [ecosystem.config.js](ecosystem.config.js) under the `env` section of each app.

## Manual Service Management

If you need to run services individually without PM2:

### Telegram Bot
```bash
cd telegram-bot && node index.js
```

### MCP Server
```bash
cd mcp-server && node dist/index.js
```

### Watcher
```bash
cd watcher && node watcher.js
```
