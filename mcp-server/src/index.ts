#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import fs from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import fetch from "node-fetch";
import Database from "better-sqlite3";

// Configuration
const CONFIG_PATH = process.env.CONFIG_PATH || path.join(process.env.HOME!, '.claude-telegram', 'config.json');
const QUEUE_PATH = process.env.QUEUE_PATH || path.join(process.env.HOME!, '.claude-telegram', 'queue.json');
const DB_PATH = process.env.DB_PATH || path.join(process.env.HOME!, '.claude-telegram', 'conversations.db');

interface Config {
  telegramBotToken: string;
  allowedChatIds: number[];
  queuePollIntervalMs: number;
}

interface Task {
  id: string;
  timestamp: string;
  message: string;
  status: 'pending' | 'processing' | 'completed';
  chatId: number;
  userId: number;
  username: string;
  result: string | null;
  updatedAt?: string;
  // Plan mode fields
  planMode?: boolean;
  planStatus?: 'planning' | 'awaiting_approval' | 'approved' | 'rejected' | null;
  planContent?: string | null;
}

interface QueueData {
  tasks: Task[];
}

// Load configuration
async function loadConfig(): Promise<Config> {
  try {
    const configData = await fs.readFile(CONFIG_PATH, 'utf8');
    return JSON.parse(configData);
  } catch (error) {
    console.error('Error loading config:', error);
    throw new Error(`Failed to load config from ${CONFIG_PATH}`);
  }
}

// Queue management functions
async function readQueue(): Promise<QueueData> {
  try {
    if (!existsSync(QUEUE_PATH)) {
      return { tasks: [] };
    }
    const data = await fs.readFile(QUEUE_PATH, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading queue:', error);
    return { tasks: [] };
  }
}

async function writeQueue(queueData: QueueData): Promise<void> {
  try {
    await fs.writeFile(QUEUE_PATH, JSON.stringify(queueData, null, 2));
  } catch (error) {
    console.error('Error writing queue:', error);
    throw error;
  }
}

// Telegram API function
async function sendTelegramMessage(chatId: number, message: string, botToken: string): Promise<void> {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'Markdown',
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Telegram API error: ${error}`);
    }
  } catch (error) {
    console.error('Error sending Telegram message:', error);
    throw error;
  }
}

// Define tools
const TOOLS: Tool[] = [
  {
    name: "telegram_get_pending_tasks",
    description: "Get all pending tasks from the Telegram queue. Returns a list of tasks that need to be processed.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "telegram_mark_processing",
    description: "Mark a task as currently being processed. This updates the task status to 'processing'.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: {
          type: "string",
          description: "The ID of the task to mark as processing",
        },
      },
      required: ["taskId"],
    },
  },
  {
    name: "telegram_send_response",
    description: "Send a message back to Telegram for a specific task. Use this to send progress updates or intermediate results.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: {
          type: "string",
          description: "The ID of the task this response is for",
        },
        message: {
          type: "string",
          description: "The message to send to Telegram (supports Markdown formatting)",
        },
      },
      required: ["taskId", "message"],
    },
  },
  {
    name: "telegram_complete_task",
    description: "Mark a task as completed and optionally send a final result message. This removes the task from the queue.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: {
          type: "string",
          description: "The ID of the task to complete",
        },
        result: {
          type: "string",
          description: "The final result message to send (supports Markdown formatting)",
        },
      },
      required: ["taskId", "result"],
    },
  },
  {
    name: "telegram_submit_plan",
    description: "Submit an implementation plan for user approval. This sends the plan to Telegram and sets the task to await approval. Use this in plan mode after creating your plan.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: {
          type: "string",
          description: "The ID of the task this plan is for",
        },
        planSummary: {
          type: "string",
          description: "A brief summary of what the plan will accomplish (1-2 sentences)",
        },
        planDetails: {
          type: "string",
          description: "The full plan details including files to modify, steps to take, etc. (supports Markdown)",
        },
      },
      required: ["taskId", "planSummary", "planDetails"],
    },
  },
];

// Create server instance
const server = new Server(
  {
    name: "telegram-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// List tools handler
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools: TOOLS };
});

// Call tool handler
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "telegram_get_pending_tasks": {
        const queue = await readQueue();
        const pendingTasks = queue.tasks.filter(task => task.status === 'pending');

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                success: true,
                count: pendingTasks.length,
                tasks: pendingTasks.map(task => ({
                  id: task.id,
                  timestamp: task.timestamp,
                  message: task.message,
                  username: task.username,
                  chatId: task.chatId,
                })),
              }, null, 2),
            },
          ],
        };
      }

      case "telegram_mark_processing": {
        const { taskId } = args as { taskId: string };
        const queue = await readQueue();
        const taskIndex = queue.tasks.findIndex(t => t.id === taskId);

        if (taskIndex === -1) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ success: false, error: "Task not found" }),
              },
            ],
          };
        }

        queue.tasks[taskIndex].status = 'processing';
        queue.tasks[taskIndex].updatedAt = new Date().toISOString();
        await writeQueue(queue);

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ success: true, message: "Task marked as processing" }),
            },
          ],
        };
      }

      case "telegram_send_response": {
        const { taskId, message } = args as { taskId: string; message: string };
        const queue = await readQueue();
        const task = queue.tasks.find(t => t.id === taskId);

        if (!task) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ success: false, error: "Task not found" }),
              },
            ],
          };
        }

        const config = await loadConfig();
        await sendTelegramMessage(task.chatId, message, config.telegramBotToken);

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ success: true, message: "Response sent to Telegram" }),
            },
          ],
        };
      }

      case "telegram_complete_task": {
        const { taskId, result } = args as { taskId: string; result: string };
        const queue = await readQueue();
        const task = queue.tasks.find(t => t.id === taskId);

        if (!task) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ success: false, error: "Task not found" }),
              },
            ],
          };
        }

        // Send final message to Telegram
        const config = await loadConfig();
        await sendTelegramMessage(task.chatId, result, config.telegramBotToken);

        // Store assistant's response in SQLite
        if (existsSync(DB_PATH)) {
          try {
            const db = new Database(DB_PATH);

            // Insert assistant message
            db.prepare(`
              INSERT INTO messages (chat_id, task_id, timestamp, role, content)
              VALUES (?, ?, ?, 'assistant', ?)
            `).run(task.chatId, taskId, new Date().toISOString(), result);

            db.close();
          } catch (err) {
            console.error('Failed to store assistant response:', err);
          }
        }

        // Remove task from queue
        queue.tasks = queue.tasks.filter(t => t.id !== taskId);
        await writeQueue(queue);

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ success: true, message: "Task completed and removed from queue" }),
            },
          ],
        };
      }

      case "telegram_submit_plan": {
        const { taskId, planSummary, planDetails } = args as {
          taskId: string;
          planSummary: string;
          planDetails: string;
        };
        const queue = await readQueue();
        const taskIndex = queue.tasks.findIndex(t => t.id === taskId);

        if (taskIndex === -1) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ success: false, error: "Task not found" }),
              },
            ],
          };
        }

        const task = queue.tasks[taskIndex];

        // Format the plan message for Telegram
        const planMessage =
          `📋 *Implementation Plan*\n\n` +
          `*Summary:* ${planSummary}\n\n` +
          `*Details:*\n${planDetails}\n\n` +
          `---\n` +
          `Reply *yes* to approve and implement, or *no* to reject.`;

        // Send plan to Telegram
        const config = await loadConfig();
        await sendTelegramMessage(task.chatId, planMessage, config.telegramBotToken);

        // Update task status to awaiting approval
        queue.tasks[taskIndex].planStatus = 'awaiting_approval';
        queue.tasks[taskIndex].planContent = planDetails;
        queue.tasks[taskIndex].status = 'processing'; // Keep as processing while awaiting
        queue.tasks[taskIndex].updatedAt = new Date().toISOString();
        await writeQueue(queue);

        // Store plan in conversation history
        if (existsSync(DB_PATH)) {
          try {
            const db = new Database(DB_PATH);
            db.prepare(`
              INSERT INTO messages (chat_id, task_id, timestamp, role, content)
              VALUES (?, ?, ?, 'assistant', ?)
            `).run(task.chatId, taskId, new Date().toISOString(), `[PLAN]\n${planSummary}\n\n${planDetails}`);
            db.close();
          } catch (err) {
            console.error('Failed to store plan in conversation:', err);
          }
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                success: true,
                message: "Plan submitted and sent to user for approval. The task is now awaiting user response.",
              }),
            },
          ],
        };
      }

      default:
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ success: false, error: `Unknown tool: ${name}` }),
            },
          ],
        };
    }
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            success: false,
            error: error instanceof Error ? error.message : String(error),
          }),
        },
      ],
    };
  }
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Telegram MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
