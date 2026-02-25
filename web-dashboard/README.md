# Telegram Task Queue - Kanban Board Dashboard

A modern web-based Kanban board interface for managing your Telegram task queue. This dashboard provides a visual interface to view, create, and manage tasks alongside the existing Telegram bot integration.

## Features

- **Real-time Updates**: WebSocket connection for live task status updates
- **Kanban Board**: Drag-and-drop interface with three columns (Pending, Processing, Completed)
- **Manual Task Creation**: Add tasks directly from the dashboard
- **Task Details**: Click on any task to view full details
- **Statistics**: Live stats showing task counts by status
- **Responsive Design**: Works on desktop, tablet, and mobile devices
- **Dark Theme**: Easy on the eyes with a modern dark color scheme

## Architecture

```
web-dashboard/
├── server/           # Express.js backend
│   ├── index.js      # API server + WebSocket
│   └── package.json
└── client/           # React frontend
    ├── src/
    │   ├── App.jsx   # Main Kanban board component
    │   ├── App.css   # Styling
    │   ├── main.jsx  # React entry point
    │   └── index.css # Global styles
    ├── index.html
    ├── vite.config.js
    └── package.json
```

## Installation

### 1. Install Server Dependencies

```bash
cd web-dashboard/server
npm install
```

### 2. Install Client Dependencies

```bash
cd ../client
npm install
```

## Running the Dashboard

### Development Mode (Recommended)

**Terminal 1 - Start the Backend Server:**
```bash
cd web-dashboard/server
npm run dev
```
Server will run on `http://localhost:3001`

**Terminal 2 - Start the Frontend:**
```bash
cd web-dashboard/client
npm run dev
```
Frontend will run on `http://localhost:3000`

### Production Mode

**Build the Frontend:**
```bash
cd web-dashboard/client
npm run build
```

**Start the Server:**
```bash
cd web-dashboard/server
npm start
```

Then open `http://localhost:3000` in your browser.

## API Endpoints

The backend server exposes the following REST API endpoints:

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/tasks` | Get all tasks |
| GET | `/api/tasks/:id` | Get specific task by ID |
| POST | `/api/tasks` | Create a new task |
| PATCH | `/api/tasks/:id` | Update task status |
| DELETE | `/api/tasks/:id` | Delete a task |
| GET | `/api/stats` | Get queue statistics |
| GET | `/api/conversations/:userId` | Get conversation history |
| GET | `/api/health` | Health check |

### WebSocket Events

- **Connection**: `ws://localhost:3001`
- **Event Type**: `queue_update`
- **Payload**: Array of all tasks

## Usage

### Adding Tasks Manually

1. Open the dashboard in your browser
2. Type your task message in the input field at the top
3. Click "Add Task" or press Enter
4. The task will appear in the "Pending" column

### Managing Tasks via Drag-and-Drop

1. Click and hold on any task card
2. Drag it to a different column (Pending, Processing, or Completed)
3. Release to drop - the status will update automatically

### Viewing Task Details

- Click on any task card to open a modal with full details
- View message, result, timestamps, and user information
- Close the modal by clicking the X or clicking outside

### Deleting Tasks

- Hover over a task card
- Click the × button in the top-right corner
- Confirm the deletion

### Tasks from Telegram

- Tasks sent via Telegram will automatically appear in the dashboard
- Status updates from the watcher/Claude Code will reflect in real-time
- Completed tasks will show their results

## Integration with Existing System

The dashboard integrates seamlessly with your existing Telegram bot setup:

1. **Reads from the same queue**: Uses `~/.claude-telegram/queue.json`
2. **Shares the database**: Accesses `~/.claude-telegram/conversations.db`
3. **Real-time sync**: WebSocket watches for file changes
4. **No conflicts**: The watcher and bot continue to work normally

## Adding to PM2

To run the dashboard as part of your PM2 ecosystem, add this to `ecosystem.config.js`:

```javascript
{
  name: 'dashboard-server',
  script: './web-dashboard/server/index.js',
  cwd: '/Users/mohammadhasan/Desktop/Projects/telegram-claude-integration',
  watch: false,
  instances: 1,
  autorestart: true,
  max_restarts: 10,
  min_uptime: '10s',
  error_file: '.logs/dashboard-error.log',
  out_file: '.logs/dashboard-out.log',
  log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
}
```

Then run:
```bash
pm2 restart ecosystem.config.js
pm2 save
```

## Configuration

### Changing Ports

**Server Port:**
Edit `web-dashboard/server/index.js`:
```javascript
const PORT = process.env.PORT || 3001;
```

**Client Proxy:**
Edit `web-dashboard/client/vite.config.js`:
```javascript
proxy: {
  '/api': {
    target: 'http://localhost:3001',
    changeOrigin: true
  }
}
```

### WebSocket URL

Edit `web-dashboard/client/src/App.jsx`:
```javascript
const websocket = new WebSocket('ws://localhost:3001');
```

## Troubleshooting

### WebSocket Connection Issues

If the WebSocket fails to connect:
1. Check that the server is running on port 3001
2. Ensure no firewall is blocking the connection
3. Check browser console for error messages

### Tasks Not Updating

If tasks don't update in real-time:
1. Verify the queue file exists: `~/.claude-telegram/queue.json`
2. Check server logs for file watching errors
3. Try refreshing the browser

### CORS Errors

If you see CORS errors in the browser:
1. Ensure the server has CORS enabled (it should by default)
2. Check that API_BASE in `App.jsx` matches your server URL

## Development Tips

### Hot Reload

Both server and client support hot reload:
- Client: Vite provides instant HMR
- Server: Nodemon watches for file changes

### Debugging

**Server logs:**
```bash
cd web-dashboard/server
npm run dev
```

**Client logs:**
Open browser DevTools → Console

### Adding New Features

The codebase is modular and easy to extend:
- **API routes**: Add to `server/index.js`
- **UI components**: Add to `client/src/`
- **Styling**: Edit `client/src/App.css`

## Technology Stack

**Backend:**
- Express.js - Web server
- ws - WebSocket library
- better-sqlite3 - SQLite database
- cors - CORS middleware

**Frontend:**
- React 18 - UI framework
- Vite - Build tool
- react-beautiful-dnd - Drag-and-drop
- Axios - HTTP client

## License

Same as parent project.
