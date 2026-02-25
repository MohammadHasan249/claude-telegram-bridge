module.exports = {
  apps: [
    {
      name: 'telegram-bot',
      cwd: './telegram-bot',
      script: 'index.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '200M',
      env: {
        NODE_ENV: 'production'
      },
      error_file: '../.logs/telegram-bot-error.log',
      out_file: '../.logs/telegram-bot-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true
    },
    {
      name: 'mcp-server',
      cwd: './mcp-server',
      script: 'dist/index.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '200M',
      env: {
        NODE_ENV: 'production'
      },
      error_file: '../.logs/mcp-server-error.log',
      out_file: '../.logs/mcp-server-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      // MCP server runs on stdio, might exit quickly
      min_uptime: '5s',
      max_restarts: 10
    },
    {
      name: 'watcher',
      cwd: './watcher',
      script: 'watcher.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '200M',
      env: {
        NODE_ENV: 'production'
      },
      error_file: '../.logs/watcher-error.log',
      out_file: '../.logs/watcher-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true
    },
    {
      name: 'dashboard-server',
      cwd: './web-dashboard/server',
      script: 'index.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '200M',
      env: {
        NODE_ENV: 'production',
        PORT: 3001
      },
      error_file: '../../.logs/dashboard-server-error.log',
      out_file: '../../.logs/dashboard-server-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true
    },
    {
      name: 'dashboard-client',
      cwd: './web-dashboard/client',
      script: 'npm',
      args: 'run dev -- --host --port 3000',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '300M',
      env: {
        NODE_ENV: 'development'
      },
      error_file: '../../.logs/dashboard-client-error.log',
      out_file: '../../.logs/dashboard-client-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true
    }
  ]
};
