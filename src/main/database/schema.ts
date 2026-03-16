/**
 * GoRabbit Database Schema
 *
 * SQLite schema definitions for all application tables.
 * Uses CREATE TABLE IF NOT EXISTS for safe re-execution.
 */

export const SCHEMA_SQL = `
-- Conversations table
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  roleId TEXT,
  modelProvider TEXT,
  modelName TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Messages table
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY NOT NULL,
  conversationId TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('system', 'user', 'assistant', 'tool')),
  content TEXT NOT NULL,
  tokenCount INTEGER,
  model TEXT,
  toolCalls TEXT,
  toolCallId TEXT,
  toolName TEXT,
  createdAt INTEGER NOT NULL,
  FOREIGN KEY (conversationId) REFERENCES conversations(id) ON DELETE CASCADE
);

-- Archived messages table (cold storage for long conversations)
CREATE TABLE IF NOT EXISTS messages_archive (
  id TEXT PRIMARY KEY NOT NULL,
  conversationId TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('system', 'user', 'assistant', 'tool')),
  content TEXT NOT NULL,
  tokenCount INTEGER,
  model TEXT,
  toolCalls TEXT,
  toolCallId TEXT,
  toolName TEXT,
  createdAt INTEGER NOT NULL,
  archivedAt INTEGER NOT NULL,
  FOREIGN KEY (conversationId) REFERENCES conversations(id) ON DELETE CASCADE
);

-- Model providers table
CREATE TABLE IF NOT EXISTS model_providers (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('openai', 'claude', 'deepseek', 'ollama', 'custom')),
  baseUrl TEXT NOT NULL,
  apiKey TEXT NOT NULL,
  models TEXT NOT NULL DEFAULT '[]',
  isActive INTEGER NOT NULL DEFAULT 1,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Memories table
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY NOT NULL,
  layer TEXT NOT NULL CHECK(layer IN ('conversation', 'session', 'semantic', 'user_profile', 'global')),
  key TEXT NOT NULL,
  content TEXT NOT NULL,
  source TEXT,
  conversationId TEXT,
  relevanceScore REAL,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  expiresAt INTEGER
);

-- Roles table
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  systemPrompt TEXT NOT NULL,
  icon TEXT,
  isBuiltin INTEGER NOT NULL DEFAULT 0,
  variables TEXT NOT NULL DEFAULT '{}',
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Integrations table
CREATE TABLE IF NOT EXISTS integrations (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('dingtalk', 'feishu', 'wecom', 'telegram', 'slack', 'discord')),
  name TEXT NOT NULL,
  webhookUrl TEXT NOT NULL,
  secret TEXT,
  outboundUrl TEXT,
  robotCode TEXT,
  lastOpenConversationId TEXT,
  defaultTargetId TEXT,
  defaultTargetType TEXT,
  isActive INTEGER NOT NULL DEFAULT 1,
  agentId TEXT,
  lastTestedAt INTEGER,
  lastStatus TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Tool calls table (audit log)
CREATE TABLE IF NOT EXISTS tool_calls (
  id TEXT PRIMARY KEY NOT NULL,
  conversationId TEXT NOT NULL,
  messageId TEXT,
  toolName TEXT NOT NULL,
  arguments TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'running', 'completed', 'failed', 'denied')),
  output TEXT,
  error TEXT,
  durationMs INTEGER,
  createdAt INTEGER NOT NULL,
  FOREIGN KEY (conversationId) REFERENCES conversations(id) ON DELETE CASCADE
);

-- Tool permissions table
CREATE TABLE IF NOT EXISTS tool_permissions (
  id TEXT PRIMARY KEY NOT NULL,
  toolName TEXT,
  category TEXT,
  mode TEXT NOT NULL DEFAULT 'ask' CHECK(mode IN ('allow_all', 'deny_all', 'ask')),
  createdAt INTEGER NOT NULL
);

-- Skills table
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY NOT NULL,
  dirName TEXT NOT NULL,
  isEnabled INTEGER NOT NULL DEFAULT 1,
  settings TEXT NOT NULL DEFAULT '{}',
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Agents table
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY NOT NULL,
  dirName TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  systemPrompt TEXT NOT NULL,
  icon TEXT,
  category TEXT,
  skills TEXT NOT NULL DEFAULT '[]',
  maxIterations INTEGER NOT NULL DEFAULT 10,
  timeout INTEGER NOT NULL DEFAULT 120,
  isBuiltin INTEGER NOT NULL DEFAULT 0,
  isEnabled INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'user',
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Platforms table
CREATE TABLE IF NOT EXISTS platforms (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  displayName TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  website TEXT,
  apiEndpoint TEXT,
  apiKey TEXT,
  status TEXT NOT NULL DEFAULT 'not_installed' CHECK(status IN ('not_installed', 'installed', 'installing', 'error')),
  config TEXT NOT NULL DEFAULT '{}',
  installedAt INTEGER,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Indexes for common lookups
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id
  ON messages(conversationId);

CREATE INDEX IF NOT EXISTS idx_messages_created_at
  ON messages(createdAt);

CREATE INDEX IF NOT EXISTS idx_messages_conv_created_id
  ON messages(conversationId, createdAt, id);

CREATE INDEX IF NOT EXISTS idx_messages_archive_conversation_id
  ON messages_archive(conversationId);

CREATE INDEX IF NOT EXISTS idx_messages_archive_created_at
  ON messages_archive(createdAt);

CREATE INDEX IF NOT EXISTS idx_messages_archive_conv_created_id
  ON messages_archive(conversationId, createdAt, id);

CREATE INDEX IF NOT EXISTS idx_memories_layer
  ON memories(layer);

CREATE INDEX IF NOT EXISTS idx_memories_conversation_id
  ON memories(conversationId);

CREATE INDEX IF NOT EXISTS idx_memories_key
  ON memories(key);

CREATE INDEX IF NOT EXISTS idx_memories_expires_at
  ON memories(expiresAt);

CREATE INDEX IF NOT EXISTS idx_conversations_updated_at
  ON conversations(updatedAt);

CREATE INDEX IF NOT EXISTS idx_conversations_role_id
  ON conversations(roleId);

CREATE INDEX IF NOT EXISTS idx_roles_is_builtin
  ON roles(isBuiltin);

CREATE INDEX IF NOT EXISTS idx_integrations_type
  ON integrations(type);

CREATE INDEX IF NOT EXISTS idx_model_providers_type
  ON model_providers(type);

CREATE INDEX IF NOT EXISTS idx_tool_calls_conversation_id
  ON tool_calls(conversationId);

CREATE INDEX IF NOT EXISTS idx_tool_calls_tool_name
  ON tool_calls(toolName);

CREATE INDEX IF NOT EXISTS idx_tool_calls_created_at
  ON tool_calls(createdAt);

CREATE INDEX IF NOT EXISTS idx_tool_permissions_tool_name
  ON tool_permissions(toolName);

CREATE INDEX IF NOT EXISTS idx_skills_dir_name
  ON skills(dirName);

CREATE INDEX IF NOT EXISTS idx_agents_category
  ON agents(category);

CREATE INDEX IF NOT EXISTS idx_agents_source
  ON agents(source);

-- Task Plans table (Agent dispatch persistence)
CREATE TABLE IF NOT EXISTS task_plans (
  id TEXT PRIMARY KEY,
  conversationId TEXT NOT NULL,
  userRequest TEXT NOT NULL,
  steps TEXT NOT NULL,
  status TEXT DEFAULT 'planning',
  createdAt INTEGER NOT NULL,
  completedAt INTEGER,
  FOREIGN KEY (conversationId) REFERENCES conversations(id)
);
CREATE INDEX IF NOT EXISTS idx_task_plans_conversation ON task_plans(conversationId);
CREATE INDEX IF NOT EXISTS idx_task_plans_status ON task_plans(status);

-- Workflows table
CREATE TABLE IF NOT EXISTS workflows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  nodes TEXT NOT NULL,
  edges TEXT DEFAULT '[]',
  isEnabled INTEGER DEFAULT 1,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Workflow runs table (execution history)
CREATE TABLE IF NOT EXISTS workflow_runs (
  id TEXT PRIMARY KEY,
  workflowId TEXT NOT NULL,
  workflowName TEXT NOT NULL,
  status TEXT DEFAULT 'running',
  stepsJson TEXT DEFAULT '[]',
  startedAt INTEGER,
  completedAt INTEGER
);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_workflow_id ON workflow_runs(workflowId);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_started_at ON workflow_runs(startedAt);

-- Knowledge items table
CREATE TABLE IF NOT EXISTS knowledge_items (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'user',
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_knowledge_items_title ON knowledge_items(title);

-- Knowledge chunks table (for vector retrieval)
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id TEXT PRIMARY KEY NOT NULL,
  knowledgeId TEXT NOT NULL,
  sourceFilePath TEXT,
  chunkIndex INTEGER NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  content TEXT NOT NULL,
  tokenCount INTEGER NOT NULL DEFAULT 0,
  vector TEXT NOT NULL DEFAULT '[]',
  createdAt INTEGER NOT NULL,
  FOREIGN KEY (knowledgeId) REFERENCES knowledge_items(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_knowledge_id ON knowledge_chunks(knowledgeId);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_category ON knowledge_chunks(category);
`;

/**
 * Migration SQL to add new columns/tables to existing databases.
 * These use IF NOT EXISTS / ADD COLUMN (SQLite 3.35+) to be idempotent.
 */
export const MIGRATION_SQL = `
-- Add new columns to messages table if they don't exist
-- SQLite doesn't support ADD COLUMN IF NOT EXISTS, so we use a pragma approach
CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY);

-- Archived messages table (cold storage)
CREATE TABLE IF NOT EXISTS messages_archive (
  id TEXT PRIMARY KEY NOT NULL,
  conversationId TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('system', 'user', 'assistant', 'tool')),
  content TEXT NOT NULL,
  tokenCount INTEGER,
  model TEXT,
  toolCalls TEXT,
  toolCallId TEXT,
  toolName TEXT,
  createdAt INTEGER NOT NULL,
  archivedAt INTEGER NOT NULL,
  FOREIGN KEY (conversationId) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_archive_conversation_id
  ON messages_archive(conversationId);

CREATE INDEX IF NOT EXISTS idx_messages_archive_created_at
  ON messages_archive(createdAt);

CREATE INDEX IF NOT EXISTS idx_messages_archive_conv_created_id
  ON messages_archive(conversationId, createdAt, id);

-- Tool calls table
CREATE TABLE IF NOT EXISTS tool_calls (
  id TEXT PRIMARY KEY NOT NULL,
  conversationId TEXT NOT NULL,
  messageId TEXT,
  toolName TEXT NOT NULL,
  arguments TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'running', 'completed', 'failed', 'denied')),
  output TEXT,
  error TEXT,
  durationMs INTEGER,
  createdAt INTEGER NOT NULL,
  FOREIGN KEY (conversationId) REFERENCES conversations(id) ON DELETE CASCADE
);

-- Tool permissions table
CREATE TABLE IF NOT EXISTS tool_permissions (
  id TEXT PRIMARY KEY NOT NULL,
  toolName TEXT,
  category TEXT,
  mode TEXT NOT NULL DEFAULT 'ask' CHECK(mode IN ('allow_all', 'deny_all', 'ask')),
  createdAt INTEGER NOT NULL
);

-- Skills table
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY NOT NULL,
  dirName TEXT NOT NULL,
  isEnabled INTEGER NOT NULL DEFAULT 1,
  settings TEXT NOT NULL DEFAULT '{}',
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Agents table
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY NOT NULL,
  dirName TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  systemPrompt TEXT NOT NULL,
  icon TEXT,
  category TEXT,
  skills TEXT NOT NULL DEFAULT '[]',
  maxIterations INTEGER NOT NULL DEFAULT 10,
  timeout INTEGER NOT NULL DEFAULT 120,
  isBuiltin INTEGER NOT NULL DEFAULT 0,
  isEnabled INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'user',
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tool_calls_conversation_id
  ON tool_calls(conversationId);

CREATE INDEX IF NOT EXISTS idx_tool_calls_tool_name
  ON tool_calls(toolName);

CREATE INDEX IF NOT EXISTS idx_tool_calls_created_at
  ON tool_calls(createdAt);

CREATE INDEX IF NOT EXISTS idx_tool_permissions_tool_name
  ON tool_permissions(toolName);

CREATE INDEX IF NOT EXISTS idx_skills_dir_name
  ON skills(dirName);

CREATE INDEX IF NOT EXISTS idx_agents_category
  ON agents(category);

CREATE INDEX IF NOT EXISTS idx_agents_source
  ON agents(source);

-- Task Plans table
CREATE TABLE IF NOT EXISTS task_plans (
  id TEXT PRIMARY KEY,
  conversationId TEXT NOT NULL,
  userRequest TEXT NOT NULL,
  steps TEXT NOT NULL,
  status TEXT DEFAULT 'planning',
  createdAt INTEGER NOT NULL,
  completedAt INTEGER,
  FOREIGN KEY (conversationId) REFERENCES conversations(id)
);
CREATE INDEX IF NOT EXISTS idx_task_plans_conversation ON task_plans(conversationId);
CREATE INDEX IF NOT EXISTS idx_task_plans_status ON task_plans(status);

-- Workflows table
CREATE TABLE IF NOT EXISTS workflows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  nodes TEXT NOT NULL,
  edges TEXT DEFAULT '[]',
  isEnabled INTEGER DEFAULT 1,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Workflow runs table (execution history)
CREATE TABLE IF NOT EXISTS workflow_runs (
  id TEXT PRIMARY KEY,
  workflowId TEXT NOT NULL,
  workflowName TEXT NOT NULL,
  status TEXT DEFAULT 'running',
  stepsJson TEXT DEFAULT '[]',
  startedAt INTEGER,
  completedAt INTEGER
);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_workflow_id ON workflow_runs(workflowId);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_started_at ON workflow_runs(startedAt);

-- Knowledge chunks table (for vector retrieval)
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id TEXT PRIMARY KEY NOT NULL,
  knowledgeId TEXT NOT NULL,
  sourceFilePath TEXT,
  chunkIndex INTEGER NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  content TEXT NOT NULL,
  tokenCount INTEGER NOT NULL DEFAULT 0,
  vector TEXT NOT NULL DEFAULT '[]',
  createdAt INTEGER NOT NULL,
  FOREIGN KEY (knowledgeId) REFERENCES knowledge_items(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_knowledge_id ON knowledge_chunks(knowledgeId);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_category ON knowledge_chunks(category);

-- Add new columns to integrations table
CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY);
`;
