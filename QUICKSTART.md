# Quick Start Guide

## Prerequisites

- Node.js installed
- Telegram account
- Claude Code installed

## Step 1: Create Your Telegram Bot

1. Open Telegram and message [@BotFather](https://t.me/botfather)
2. Send `/newbot` and follow the prompts
3. Save the bot token you receive
4. Get your Telegram user ID by messaging [@userinfobot](https://t.me/userinfobot)

## Step 2: Configure the System

Edit `~/.claude-telegram/config.json`:

```json
{
  "telegramBotToken": "YOUR_BOT_TOKEN_HERE",
  "allowedChatIds": [YOUR_USER_ID],
  "queuePollIntervalMs": 30000
}
```

Replace:
- `YOUR_BOT_TOKEN_HERE` with your bot token from BotFather
- `YOUR_USER_ID` with your Telegram user ID (should be a number)

## Step 3: Set File Permissions (Security)

```bash
chmod 600 ~/.claude-telegram/config.json
chmod 600 ~/.claude-telegram/queue.json
```

## Step 4: Start the Telegram Bot

Open a terminal and run:

```bash
cd ~/telegram-claude-integration/telegram-bot
npm start
```

You should see: `✅ Telegram bot started successfully`

## Step 5: Test Basic Functionality

1. Open Telegram and find your bot (search for the username you gave it)
2. Send `/start` to your bot
3. Send a test message like "Hello, are you working?"
4. The bot should respond with "✅ Task Queued"

## Step 6: Verify MCP Server (Important!)

Restart Claude Code to load the new MCP server, then test it:

```bash
# In a new terminal, start a Claude Code session
claude "test the telegram MCP tools"
```

Within that session, ask:
"Use telegram_get_pending_tasks to show me my queued tasks"

You should see the test message you sent.

## Step 7: Process a Task Manually

In Claude Code, say:
"Process the pending Telegram task and respond back"

Claude Code will:
1. Read the task using `telegram_get_pending_tasks`
2. Mark it as processing with `telegram_mark_processing`
3. Complete it and send a response with `telegram_complete_task`

Check your Telegram - you should receive a response!

## Step 8 (Optional): Set Up Automatic Processing

If you want tasks to be processed automatically without manual intervention:

Open a new terminal and run:

```bash
cd ~/telegram-claude-integration/watcher
npm start
```

Now when you send a message to your bot, the watcher will automatically:
1. Detect the new task
2. Spawn Claude Code
3. Process the task
4. Send the result back to Telegram

## Usage

### Manual Mode (Steps 1-7 only)

1. Send message to Telegram bot
2. Run Claude Code: `claude "Check for new Telegram tasks"`
3. Let Claude Code process and respond

### Automatic Mode (With watcher running)

1. Send message to Telegram bot
2. Wait ~30 seconds (or less if using file watching)
3. Receive response in Telegram automatically

## Commands Available in Telegram

- `/start` - Show welcome message
- `/status` - Show queue statistics
- `/pending` - List all pending tasks
- `/help` - Get help

## Example Conversations

### Example 1: Code Review

**You (Telegram):** Review auth.ts for security issues

**Claude Code:** (Automatically reads files, analyzes code)

**You (Telegram):** (Receives detailed security review)

### Example 2: Quick Question

**You (Telegram):** What dependencies are in package.json of my project X?

**Claude Code:** (Reads the file)

**You (Telegram):** (Receives list of dependencies)

### Example 3: Refactoring

**You (Telegram):** Refactor the database connection module to use connection pooling

**Claude Code:** (Makes changes, tests them)

**You (Telegram):** (Receives summary of changes made)

## Troubleshooting

### Bot doesn't respond to messages

- Check that the bot is running (`npm start` in telegram-bot directory)
- Verify your chat ID is in the `allowedChatIds` array in config.json
- Check the console output for errors

### MCP tools not available in Claude Code

- Restart Claude Code after adding the MCP server configuration
- Verify the path in `~/.claude/settings.local.json` is correct
- Check that the MCP server built successfully: `ls ~/telegram-claude-integration/mcp-server/dist/`

### Watcher not processing tasks

- Check the watcher is running
- Look at logs: `tail -f ~/.claude-telegram/logs/watcher.log`
- Verify the `claude` command works from your terminal
- Make sure only one watcher instance is running

### Permission errors

```bash
chmod 600 ~/.claude-telegram/config.json
chmod 600 ~/.claude-telegram/queue.json
chown -R $USER:$USER ~/.claude-telegram/
```

## File Locations

- Config: `~/.claude-telegram/config.json`
- Queue: `~/.claude-telegram/queue.json`
- Logs: `~/.claude-telegram/logs/watcher.log`
- Project: `~/telegram-claude-integration/`
- Claude Config: `~/.claude/settings.local.json`

## Security Notes

1. **Never commit your bot token** - It's in config.json which is in your home directory (safe)
2. **Restrict chat IDs** - Only your Telegram user ID should be in `allowedChatIds`
3. **Secure file permissions** - Run the chmod commands above
4. **Monitor logs** - Check watcher logs regularly for suspicious activity

## What's Next?

Now that the basic system is working, you can:

1. **Enhance Context**: Modify the watcher to include project context in prompts
2. **Add Persistence**: Store conversation history for multi-turn tasks
3. **Rich Responses**: Add file attachments, code formatting, inline keyboards
4. **Multiple Projects**: Add project selection commands
5. **Voice Support**: Integrate Telegram voice message transcription

See the main README.md for architecture details and advanced configuration.
