import React, { useState, useEffect } from 'react';
import { DragDropContext, Droppable, Draggable } from 'react-beautiful-dnd';
import axios from 'axios';
import './App.css';

const API_BASE = 'http://localhost:3001/api';

function App() {
  const [activeTab, setActiveTab] = useState(() => localStorage.getItem('activeTab') || 'board');
  const [tasks, setTasks] = useState([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, processing: 0, completed: 0 });
  const [newTaskMessage, setNewTaskMessage] = useState('');
  const [selectedTask, setSelectedTask] = useState(null);
  const [history, setHistory] = useState({ conversations: [], threads: [] });
  const [expandedThread, setExpandedThread] = useState(null);
  const [ws, setWs] = useState(null);

  const switchTab = (tab) => {
    setActiveTab(tab);
    localStorage.setItem('activeTab', tab);
  };

  // Connect to WebSocket with auto-reconnect (no page reload)
  useEffect(() => {
    let dead = false;

    function connect() {
      const websocket = new WebSocket('ws://localhost:3001');

      websocket.onopen = () => {
        console.log('WebSocket connected');
        setWs(websocket);
      };

      websocket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'queue_update') {
          setTasks(data.data);
          calculateStats(data.data);
        }
      };

      websocket.onclose = () => {
        if (!dead) setTimeout(connect, 3000);
      };
    }

    connect();
    return () => { dead = true; if (ws) ws.close(); };
  }, []);

  useEffect(() => {
    fetchTasks();
  }, []);

  useEffect(() => {
    if (activeTab === 'history') fetchHistory();
  }, [activeTab]);

  const fetchTasks = async () => {
    try {
      const response = await axios.get(`${API_BASE}/tasks`);
      setTasks(response.data);
      calculateStats(response.data);
    } catch (error) {
      console.error('Error fetching tasks:', error);
    }
  };

  const fetchHistory = async () => {
    try {
      const response = await axios.get(`${API_BASE}/history`);
      setHistory(response.data);
    } catch (error) {
      console.error('Error fetching history:', error);
    }
  };

  const calculateStats = (taskList) => {
    setStats({
      total: taskList.length,
      pending: taskList.filter(t => t.status === 'pending').length,
      processing: taskList.filter(t => t.status === 'processing').length,
      completed: taskList.filter(t => t.status === 'completed').length
    });
  };

  const createTask = async (e) => {
    e.preventDefault();
    if (!newTaskMessage.trim()) return;
    try {
      await axios.post(`${API_BASE}/tasks`, {
        message: newTaskMessage,
        chatId: 0,
        userId: 0,
        username: 'dashboard'
      });
      setNewTaskMessage('');
    } catch (error) {
      console.error('Error creating task:', error);
      alert('Failed to create task');
    }
  };

  const deleteTask = async (taskId) => {
    if (!confirm('Are you sure you want to delete this task?')) return;
    try {
      await axios.delete(`${API_BASE}/tasks/${taskId}`);
    } catch (error) {
      console.error('Error deleting task:', error);
      alert('Failed to delete task');
    }
  };

  const onDragEnd = async (result) => {
    if (!result.destination) return;
    const { draggableId, source, destination } = result;
    if (source.droppableId === destination.droppableId) return;
    try {
      await axios.patch(`${API_BASE}/tasks/${draggableId}`, { status: destination.droppableId });
    } catch (error) {
      console.error('Error updating task:', error);
      alert('Failed to update task status');
    }
  };

  const getTasksByStatus = (status) => tasks.filter(task => task.status === status);

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleString();
  };

  const formatRelative = (dateString) => {
    if (!dateString) return '';
    const diff = Date.now() - new Date(dateString).getTime();
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  // ── Board components ─────────────────────────────────────────────────────

  const TaskCard = ({ task, index }) => (
    <Draggable draggableId={task.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className={`task-card ${snapshot.isDragging ? 'dragging' : ''}`}
          onClick={() => setSelectedTask(task)}
        >
          <div className="task-header">
            <span className="task-username">{task.username}</span>
            <button className="delete-btn" onClick={(e) => { e.stopPropagation(); deleteTask(task.id); }}>×</button>
          </div>
          <div className="task-message">{task.message}</div>
          <div className="task-footer">
            <span className="task-time">{formatDate(task.timestamp)}</span>
          </div>
        </div>
      )}
    </Draggable>
  );

  const Column = ({ status, title, tasks }) => (
    <div className={`kanban-column ${status}`}>
      <div className="column-header">
        <h2>{title}</h2>
        <span className="task-count">{tasks.length}</span>
      </div>
      <Droppable droppableId={status}>
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className={`task-list ${snapshot.isDraggingOver ? 'drag-over' : ''}`}
          >
            {tasks.map((task, index) => <TaskCard key={task.id} task={task} index={index} />)}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </div>
  );

  // ── History components ────────────────────────────────────────────────────

  const ConversationStats = ({ conv }) => (
    <div className="conv-stats">
      <div className="conv-stat">
        <span className="conv-stat-label">Total messages</span>
        <span className="conv-stat-value">{conv.total_messages}</span>
      </div>
      <div className="conv-stat">
        <span className="conv-stat-label">Summarized</span>
        <span className="conv-stat-value">{conv.summarized_count}</span>
      </div>
      <div className="conv-stat">
        <span className="conv-stat-label">Tokens saved</span>
        <span className="conv-stat-value">{conv.tokens_saved?.toLocaleString() ?? 0}</span>
      </div>
      <div className="conv-stat">
        <span className="conv-stat-label">Last active</span>
        <span className="conv-stat-value">{formatRelative(conv.last_message_at)}</span>
      </div>
    </div>
  );

  const ThreadItem = ({ thread }) => {
    const isOpen = expandedThread === thread.taskId;
    const userMsg = thread.messages.find(m => m.role === 'user');
    const preview = userMsg?.content?.slice(0, 100) ?? '(no content)';

    return (
      <div className={`thread-item ${isOpen ? 'open' : ''}`}>
        <div className="thread-summary" onClick={() => setExpandedThread(isOpen ? null : thread.taskId)}>
          <div className="thread-preview">
            <span className="thread-preview-text">{preview}{userMsg?.content?.length > 100 ? '…' : ''}</span>
            <span className="thread-meta">
              {thread.messages.length} message{thread.messages.length !== 1 ? 's' : ''}
              &nbsp;·&nbsp;
              {formatRelative(thread.startedAt)}
            </span>
          </div>
          <span className="thread-toggle">{isOpen ? '▲' : '▼'}</span>
        </div>

        {isOpen && (
          <div className="thread-messages">
            {thread.messages.map(msg => (
              <div key={msg.id} className={`chat-bubble ${msg.role}`}>
                <span className="bubble-role">{msg.role === 'user' ? 'You' : 'Claude'}</span>
                <div className="bubble-content">{msg.content}</div>
                <span className="bubble-time">{formatDate(msg.timestamp)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const HistoryTab = () => {
    const conv = history.conversations[0];
    return (
      <div className="history-tab">
        {conv && (
          <div className="history-section">
            <h3 className="history-section-title">Conversation Stats</h3>
            <ConversationStats conv={conv} />
            {conv.summary && (
              <div className="history-summary">
                <span className="summary-label">Compacted summary</span>
                <p>{conv.summary}</p>
              </div>
            )}
          </div>
        )}

        <div className="history-section">
          <h3 className="history-section-title">
            Message Threads
            <span className="thread-count">{history.threads.length}</span>
          </h3>
          {history.threads.length === 0 ? (
            <div className="empty-state">No messages yet.</div>
          ) : (
            <div className="thread-list">
              {history.threads.map(thread => (
                <ThreadItem key={thread.taskId} thread={thread} />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="app">
      <header className="header">
        <div className="header-content">
          <h1>Telegram Task Queue</h1>
          <div className="stats">
            <div className="stat"><span className="stat-label">Total</span><span className="stat-value">{stats.total}</span></div>
            <div className="stat"><span className="stat-label">Pending</span><span className="stat-value pending">{stats.pending}</span></div>
            <div className="stat"><span className="stat-label">Processing</span><span className="stat-value processing">{stats.processing}</span></div>
            <div className="stat"><span className="stat-label">Completed</span><span className="stat-value completed">{stats.completed}</span></div>
          </div>
        </div>
      </header>

      <div className="tab-bar">
        <button className={`tab-btn ${activeTab === 'board' ? 'active' : ''}`} onClick={() => switchTab('board')}>Board</button>
        <button className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`} onClick={() => switchTab('history')}>History</button>
      </div>

      {activeTab === 'board' && (
        <>
          <div className="new-task-section">
            <form onSubmit={createTask} className="new-task-form">
              <input
                type="text"
                value={newTaskMessage}
                onChange={(e) => setNewTaskMessage(e.target.value)}
                placeholder="Enter a new task..."
                className="new-task-input"
              />
              <button type="submit" className="new-task-btn">Add Task</button>
            </form>
          </div>

          <DragDropContext onDragEnd={onDragEnd}>
            <div className="kanban-board">
              <Column status="pending" title="Pending" tasks={getTasksByStatus('pending')} />
              <Column status="processing" title="Processing" tasks={getTasksByStatus('processing')} />
              <Column status="completed" title="Completed" tasks={getTasksByStatus('completed')} />
            </div>
          </DragDropContext>
        </>
      )}

      {activeTab === 'history' && <HistoryTab />}

      {selectedTask && (
        <div className="modal-overlay" onClick={() => setSelectedTask(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Task Details</h2>
              <button className="modal-close" onClick={() => setSelectedTask(null)}>×</button>
            </div>
            <div className="modal-body">
              <div className="detail-row"><label>Status:</label><span className={`status-badge ${selectedTask.status}`}>{selectedTask.status}</span></div>
              <div className="detail-row"><label>User:</label><span>{selectedTask.username}</span></div>
              <div className="detail-row"><label>Created:</label><span>{formatDate(selectedTask.timestamp)}</span></div>
              <div className="detail-row"><label>Updated:</label><span>{formatDate(selectedTask.updatedAt)}</span></div>
              <div className="detail-row"><label>Message:</label><div className="message-box">{selectedTask.message}</div></div>
              {selectedTask.result && (
                <div className="detail-row"><label>Result:</label><div className="result-box">{selectedTask.result}</div></div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
