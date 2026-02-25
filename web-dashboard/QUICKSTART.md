# Quick Start Guide

Get your Kanban board dashboard up and running in 2 minutes!

## Prerequisites

- Node.js installed
- Existing Telegram bot setup (already done ✓)
- Terminal access

## Installation (One-Time Setup)

Already done! Dependencies are installed:
- ✓ Server dependencies
- ✓ Client dependencies

## Start the Dashboard

### Option 1: Manual Start (Best for Development)

Open **two terminal windows**:

**Terminal 1 - Backend Server:**
```bash
cd /Users/mohammadhasan/Desktop/Projects/telegram-claude-integration/web-dashboard/server
npm run dev
```

You should see:
```
🚀 Dashboard server running on http://localhost:3001
📊 Queue file: /Users/mohammadhasan/.claude-telegram/queue.json
💾 Database: /Users/mohammadhasan/.claude-telegram/conversations.db
```

**Terminal 2 - Frontend:**
```bash
cd /Users/mohammadhasan/Desktop/Projects/telegram-claude-integration/web-dashboard/client
npm run dev
```

You should see:
```
VITE v5.0.8  ready in 500 ms

➜  Local:   http://localhost:3000/
```

**Open your browser:** http://localhost:3000

### Option 2: PM2 (Best for Production)

```bash
cd /Users/mohammadhasan/Desktop/Projects/telegram-claude-integration
pm2 restart ecosystem.config.js
pm2 save
```

The dashboard server will run automatically alongside your Telegram bot.

**Note:** You'll still need to run the frontend separately:
```bash
cd web-dashboard/client
npm run dev
```

Then open: http://localhost:3000

## Using the Dashboard

### View Tasks
- **Pending**: New tasks waiting to be processed
- **Processing**: Tasks currently being worked on
- **Completed**: Finished tasks

### Add a Task Manually
1. Type your task in the input field at the top
2. Click "Add Task" or press Enter
3. Task appears in "Pending" column

### Move Tasks (Drag & Drop)
1. Click and hold a task card
2. Drag to another column
3. Release to drop

### View Task Details
- Click any task card
- See full message, result, timestamps
- Click X or outside to close

### Delete a Task
- Hover over task card
- Click the × button
- Confirm deletion

## How It Works

```
You add task manually
        ↓
    Dashboard
        ↓
   queue.json ← Telegram messages also add here
        ↓
    Watcher picks up task
        ↓
   Claude Code processes
        ↓
   Updates queue.json
        ↓
   Dashboard shows in real-time via WebSocket
```

## Troubleshooting

### "Cannot connect to WebSocket"
- Make sure the backend server is running on port 3001
- Check: http://localhost:3001/api/health

### "Tasks not showing"
- Verify queue file exists: `ls ~/.claude-telegram/queue.json`
- Check backend terminal for errors

### Port Already in Use
Change ports in:
- Backend: `web-dashboard/server/index.js` (line: `const PORT = ...`)
- Frontend: `web-dashboard/client/vite.config.js`

### Tasks Not Updating
- Refresh the browser
- Check backend terminal for WebSocket connections
- Ensure queue.json is readable

## Next Steps

✅ Dashboard is running
✅ You can add tasks manually
✅ Telegram tasks also appear here
✅ Drag-and-drop to change status
✅ Real-time updates via WebSocket

**Try it out:**
1. Send a message to your Telegram bot
2. Watch it appear in the dashboard
3. See status change as Claude processes it

Enjoy your new Kanban board! 🎉
