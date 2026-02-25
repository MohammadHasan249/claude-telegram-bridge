# Telegram ↔ Claude Code Integration

A system to interact with Claude Code through Telegram using a queue-based approach.

## Architecture

- **Telegram Bot** - Receives messages via Telegram and queues them
- **MCP Server** - Provides Claude Code tools to interact with the queue and Telegram
- **Watcher** - Monitors queue and spawns Claude Code sessions automatically

## Setup

### 1. Telegram Bot Setup

1. Create a bot via [@BotFather](https://t.me/botfather)
2. Get your bot token
3. Add token to `~/.claude-telegram/config.json`:
   ```json
   {
     "telegramBotToken": "YOUR_BOT_TOKEN_HERE",
     "allowedChatIds": [YOUR_TELEGRAM_USER_ID]
   }
   ```
4. Get your Telegram user ID by messaging [@userinfobot](https://t.me/userinfobot)

### 2. Install Dependencies

```bash
cd ~/Desktop/Projects/telegram-claude-integration

# Telegram bot
cd telegram-bot
npm install

# MCP server
cd ../mcp-server
npm install
npm run build

# Watcher
cd ../watcher
npm install
```

### 3. Configure Claude Code

Add the MCP server to `~/.claude/settings.local.json`:

```json
{
  "mcpServers": {
    "telegram": {
      "command": "node",
      "args": ["/Users/mohammadhasan/Desktop/Projects/telegram-claude-integration/mcp-server/dist/index.js"],
      "env": {
        "CONFIG_PATH": "/Users/mohammadhasan/.claude-telegram/config.json",
        "QUEUE_PATH": "/Users/mohammadhasan/.claude-telegram/queue.json"
      }
    }
  }
}
```

### 4. Run the System

**Using PM2 (Recommended - runs in background with auto-restart):**

```bash
cd ~/Desktop/Projects/telegram-claude-integration

# Install PM2 if not already installed
npm install -g pm2

# Start all services
pm2 start ecosystem.config.js

# Check status
pm2 list

# View logs
pm2 logs

# Save process list
pm2 save

# Setup auto-start on boot (optional)
pm2 startup
```

See [SERVICES.md](SERVICES.md) for detailed PM2 management commands.

**Manual Mode (for testing):**

```bash
# Terminal 1: Start Telegram bot
cd ~/Desktop/Projects/telegram-claude-integration/telegram-bot
npm start

# Terminal 2: Start watcher (optional, for automation)
cd ~/Desktop/Projects/telegram-claude-integration/watcher
npm start
```

## Usage

### Manual Mode
1. Send a message to your Telegram bot
2. Run: `claude "Check for new Telegram tasks"`
3. Claude Code will process the task and respond

### Automatic Mode
1. Start the watcher script
2. Send messages to your bot
3. Tasks are processed automatically
4. Receive responses in Telegram

## MCP Tools Available

- `telegram_get_pending_tasks` - Get all pending tasks from queue
- `telegram_send_response` - Send a message back to Telegram
- `telegram_mark_processing` - Mark a task as being processed
- `telegram_complete_task` - Mark a task as complete and remove from queue

## Security

- Bot token stored in config file (not in git)
- Queue file permissions set to 600
- Only specified chat IDs can interact with the bot
- Command injection protection in watcher

## Development

```bash
# MCP Server development
cd mcp-server
npm run watch  # Auto-rebuild on changes

# Test MCP server manually
node dist/index.js
```
