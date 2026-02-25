# PM2 Quick Reference

## Essential Commands

### Starting & Stopping
```bash
pm2 start ecosystem.config.js    # Start all services
pm2 stop all                      # Stop all services
pm2 restart all                   # Restart all services
pm2 delete all                    # Remove all from PM2
```

### Monitoring
```bash
pm2 list                          # List all processes
pm2 monit                         # Real-time monitoring dashboard
pm2 logs                          # View logs (all services)
pm2 logs telegram-bot             # View specific service logs
```

### Individual Services
```bash
pm2 restart telegram-bot          # Restart specific service
pm2 stop watcher                  # Stop specific service
pm2 show mcp-server              # Show detailed info
```

### Startup & Persistence
```bash
pm2 save                          # Save current process list
pm2 startup                       # Show startup installation command
pm2 unstartup                     # Remove from startup
```

### Logs
```bash
pm2 logs --lines 100              # Show last 100 lines
pm2 logs --nostream               # Don't follow logs
pm2 flush                         # Clear all logs
```

## Current Setup

Your services are configured in [ecosystem.config.js](ecosystem.config.js):

- **telegram-bot** (id: 0) - Telegram bot server
- **mcp-server** (id: 1) - MCP server for Claude Code
- **watcher** (id: 2) - Queue watcher and Claude spawner

## Auto-Start on Boot

After running `pm2 save`, run the startup command PM2 provides:

```bash
sudo env PATH=$PATH:/usr/local/bin /usr/local/lib/node_modules/pm2/bin/pm2 startup launchd -u mohammadhasan --hp /Users/mohammadhasan
```

## Troubleshooting

### Watcher keeps restarting
```bash
rm -f ~/.claude-telegram/watcher.lock
pm2 restart watcher
```

### Reset everything
```bash
pm2 delete all
pm2 start ecosystem.config.js
pm2 save
```

### View detailed errors
```bash
pm2 logs watcher --err --lines 50
```

## Full Documentation

See [SERVICES.md](SERVICES.md) for complete documentation.
