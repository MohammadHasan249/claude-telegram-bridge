const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

class QueueManager {
  constructor(queuePath) {
    this.queuePath = queuePath;
    this.ensureQueueExists();
  }

  ensureQueueExists() {
    const dir = path.dirname(this.queuePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.queuePath)) {
      fs.writeFileSync(this.queuePath, JSON.stringify({ tasks: [] }, null, 2));
    }
  }

  readQueue() {
    try {
      const data = fs.readFileSync(this.queuePath, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      console.error('Error reading queue:', error);
      return { tasks: [] };
    }
  }

  writeQueue(queueData) {
    try {
      fs.writeFileSync(this.queuePath, JSON.stringify(queueData, null, 2));
    } catch (error) {
      console.error('Error writing queue:', error);
    }
  }

  addTask(message, chatId, userId, username, options = {}) {
    const queue = this.readQueue();
    const task = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      message: message,
      status: 'pending',
      chatId: chatId,
      userId: userId,
      username: username || 'unknown',
      result: null,
      // Plan mode fields
      planMode: options.planMode || false,
      planStatus: options.planMode ? 'planning' : null,
      planContent: null
    };
    queue.tasks.push(task);
    this.writeQueue(queue);
    return task;
  }

  getPendingTasks() {
    const queue = this.readQueue();
    return queue.tasks.filter(task => task.status === 'pending');
  }

  getTaskById(taskId) {
    const queue = this.readQueue();
    return queue.tasks.find(task => task.id === taskId);
  }

  updateTaskStatus(taskId, status, result = null) {
    const queue = this.readQueue();
    const taskIndex = queue.tasks.findIndex(task => task.id === taskId);
    if (taskIndex !== -1) {
      queue.tasks[taskIndex].status = status;
      if (result !== null) {
        queue.tasks[taskIndex].result = result;
      }
      queue.tasks[taskIndex].updatedAt = new Date().toISOString();
      this.writeQueue(queue);
      return true;
    }
    return false;
  }

  removeTask(taskId) {
    const queue = this.readQueue();
    queue.tasks = queue.tasks.filter(task => task.id !== taskId);
    this.writeQueue(queue);
  }

  getTaskStats() {
    const queue = this.readQueue();
    return {
      total: queue.tasks.length,
      pending: queue.tasks.filter(t => t.status === 'pending').length,
      processing: queue.tasks.filter(t => t.status === 'processing').length,
      completed: queue.tasks.filter(t => t.status === 'completed').length,
      awaitingApproval: queue.tasks.filter(t => t.planStatus === 'awaiting_approval').length
    };
  }

  // Get task awaiting approval for a specific chat
  getAwaitingApprovalTask(chatId) {
    const queue = this.readQueue();
    return queue.tasks.find(task =>
      task.chatId === chatId && task.planStatus === 'awaiting_approval'
    );
  }

  // Update plan status and optionally store plan content
  updatePlanStatus(taskId, planStatus, planContent = null) {
    const queue = this.readQueue();
    const taskIndex = queue.tasks.findIndex(task => task.id === taskId);
    if (taskIndex !== -1) {
      queue.tasks[taskIndex].planStatus = planStatus;
      if (planContent !== null) {
        queue.tasks[taskIndex].planContent = planContent;
      }
      queue.tasks[taskIndex].updatedAt = new Date().toISOString();
      this.writeQueue(queue);
      return true;
    }
    return false;
  }
}

module.exports = QueueManager;
