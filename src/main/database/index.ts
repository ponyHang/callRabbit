/**
 * GoRabbit Database Initialization
 *
 * Manages the SQLite database lifecycle using better-sqlite3.
 * Stores the database file in the Electron userData directory.
 */

import Database from 'better-sqlite3'
import { app } from 'electron'
import path from 'path'
import { SCHEMA_SQL, MIGRATION_SQL } from './schema'
import { logger } from '../../shared/utils/logger'

const TAG = 'Database'

let db: Database.Database | null = null

/**
 * Recreate a table with updated CHECK constraints.
 * SQLite does not support ALTER COLUMN, so we must recreate the table.
 */
function migrateTableCheckConstraint(
  database: Database.Database,
  tableName: string,
  newCreateSQL: string
): void {
  const tempName = `${tableName}__migrate_tmp`

  // Get existing column names
  const columns = database.pragma(`table_info(${tableName})`) as Array<{ name: string }>
  if (columns.length === 0) return // Table doesn't exist

  const colNames = columns.map(c => c.name).join(', ')

  database.exec(`
    CREATE TABLE IF NOT EXISTS ${tempName} AS SELECT * FROM ${tableName} WHERE 0;
  `)
  database.exec(`DROP TABLE IF EXISTS ${tempName}`)

  // Create new table, copy data, swap
  database.exec(newCreateSQL.replace(tableName, tempName))
  database.exec(`INSERT INTO ${tempName} (${colNames}) SELECT ${colNames} FROM ${tableName}`)
  database.exec(`DROP TABLE ${tableName}`)
  database.exec(`ALTER TABLE ${tempName} RENAME TO ${tableName}`)
}

/**
 * Check if a CHECK constraint allows a specific value for a column.
 * Tries inserting a test row and rolls back.
 */
function checkConstraintAllows(
  database: Database.Database,
  tableName: string,
  column: string,
  testValue: string
): boolean {
  try {
    // Use savepoint so we can roll back without affecting other transactions
    database.exec('SAVEPOINT check_test')
    const columns = database.pragma(`table_info(${tableName})`) as Array<{ name: string; notnull: number; dflt_value: string | null; type: string }>

    // Build a minimal INSERT with defaults for all required columns
    const colDefs = columns.map(c => {
      if (c.name === column) return { name: c.name, value: `'${testValue}'` }
      if (c.name === 'id') return { name: c.name, value: `'__check_test__'` }
      if (c.type.toUpperCase().includes('INTEGER')) return { name: c.name, value: '0' }
      if (c.type.toUpperCase().includes('REAL')) return { name: c.name, value: '0.0' }
      return { name: c.name, value: `''` }
    })

    const insertSQL = `INSERT INTO ${tableName} (${colDefs.map(c => c.name).join(', ')}) VALUES (${colDefs.map(c => c.value).join(', ')})`
    database.exec(insertSQL)
    database.exec('ROLLBACK TO check_test')
    database.exec('RELEASE check_test')
    return true
  } catch {
    try { database.exec('ROLLBACK TO check_test') } catch { /* ignore */ }
    try { database.exec('RELEASE check_test') } catch { /* ignore */ }
    return false
  }
}

/**
 * Initialize the database connection and apply the schema.
 */
export function initDatabase(): Database.Database {
  if (db) {
    return db
  }

  const dbPath = path.join(app.getPath('userData'), 'gorabbit.db')
  logger.info(TAG, 'Opening database at', dbPath)

  db = new Database(dbPath)

  // Enable WAL mode for better write performance and concurrent reads
  db.pragma('journal_mode = WAL')

  // Enable foreign key enforcement
  db.pragma('foreign_keys = ON')

  // Apply schema (all statements are IF NOT EXISTS, safe to re-run)
  db.exec(SCHEMA_SQL)

  // Run migrations for existing databases
  try {
    db.exec(MIGRATION_SQL)
  } catch {
    // Migrations are idempotent; ignore errors from already-applied changes
  }

  // Add new columns to messages table if they don't exist
  try {
    const columns = db.pragma('table_info(messages)') as Array<{ name: string }>
    const columnNames = columns.map(c => c.name)
    if (!columnNames.includes('toolCalls')) {
      db.exec('ALTER TABLE messages ADD COLUMN toolCalls TEXT')
    }
    if (!columnNames.includes('toolCallId')) {
      db.exec('ALTER TABLE messages ADD COLUMN toolCallId TEXT')
    }
    if (!columnNames.includes('toolName')) {
      db.exec('ALTER TABLE messages ADD COLUMN toolName TEXT')
    }
  } catch {
    // Column may already exist
  }

  // Add autoOperate column to conversations table if missing
  try {
    const convCols = db.pragma('table_info(conversations)') as Array<{ name: string }>
    const convColNames = convCols.map(c => c.name)
    if (!convColNames.includes('autoOperate')) {
      db.exec('ALTER TABLE conversations ADD COLUMN autoOperate INTEGER NOT NULL DEFAULT 0')
    }
  } catch {
    // Column may already exist
  }

  // Migrate CHECK constraints for existing databases
  // model_providers: add 'deepseek' and 'ollama' to type CHECK
  try {
    if (!checkConstraintAllows(db, 'model_providers', 'type', 'deepseek')) {
      logger.info(TAG, 'Migrating model_providers table to support deepseek/ollama types')
      // Temporarily disable foreign keys for migration
      db.pragma('foreign_keys = OFF')
      const migrateProviders = db.transaction(() => {
        migrateTableCheckConstraint(db!, 'model_providers', `
          CREATE TABLE model_providers (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('openai', 'claude', 'deepseek', 'ollama', 'custom')),
            baseUrl TEXT NOT NULL,
            apiKey TEXT NOT NULL,
            models TEXT NOT NULL DEFAULT '[]',
            isActive INTEGER NOT NULL DEFAULT 1,
            createdAt INTEGER NOT NULL,
            updatedAt INTEGER NOT NULL
          )
        `)
      })
      migrateProviders()
      db.pragma('foreign_keys = ON')
      // Recreate indexes
      db.exec('CREATE INDEX IF NOT EXISTS idx_model_providers_type ON model_providers(type)')
      logger.info(TAG, 'model_providers migration complete')
    }
  } catch (e) {
    logger.error(TAG, 'Failed to migrate model_providers:', e)
  }

  // messages: add 'tool' to role CHECK
  try {
    if (!checkConstraintAllows(db, 'messages', 'role', 'tool')) {
      logger.info(TAG, 'Migrating messages table to support tool role')
      db.pragma('foreign_keys = OFF')
      const migrateMessages = db.transaction(() => {
        migrateTableCheckConstraint(db!, 'messages', `
          CREATE TABLE messages (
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
          )
        `)
      })
      migrateMessages()
      db.pragma('foreign_keys = ON')
      // Recreate indexes
      db.exec('CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversationId)')
      db.exec('CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(createdAt)')
      logger.info(TAG, 'messages migration complete')
    }
  } catch (e) {
    logger.error(TAG, 'Failed to migrate messages:', e)
  }

  // Add new columns to integrations table if they don't exist
  try {
    const intCols = db.pragma('table_info(integrations)') as Array<{ name: string }>
    const intColNames = intCols.map(c => c.name)
    if (!intColNames.includes('agentId')) {
      db.exec('ALTER TABLE integrations ADD COLUMN agentId TEXT')
    }
    if (!intColNames.includes('lastTestedAt')) {
      db.exec('ALTER TABLE integrations ADD COLUMN lastTestedAt INTEGER')
    }
    if (!intColNames.includes('lastStatus')) {
      db.exec('ALTER TABLE integrations ADD COLUMN lastStatus TEXT')
    }
    if (!intColNames.includes('outboundUrl')) {
      db.exec('ALTER TABLE integrations ADD COLUMN outboundUrl TEXT')
    }
    if (!intColNames.includes('robotCode')) {
      db.exec('ALTER TABLE integrations ADD COLUMN robotCode TEXT')
    }
    if (!intColNames.includes('lastOpenConversationId')) {
      db.exec('ALTER TABLE integrations ADD COLUMN lastOpenConversationId TEXT')
    }
    if (!intColNames.includes('defaultTargetId')) {
      db.exec('ALTER TABLE integrations ADD COLUMN defaultTargetId TEXT')
    }
    if (!intColNames.includes('defaultTargetType')) {
      db.exec('ALTER TABLE integrations ADD COLUMN defaultTargetType TEXT')
    }
  } catch {
    // Columns may already exist
  }

  // integrations: add 'wecom' to type CHECK
  try {
    if (!checkConstraintAllows(db, 'integrations', 'type', 'wecom')) {
      logger.info(TAG, 'Migrating integrations table to support wecom type')
      db.pragma('foreign_keys = OFF')
      const migrateIntegrations = db.transaction(() => {
        migrateTableCheckConstraint(db!, 'integrations', `
          CREATE TABLE integrations (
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
          )
        `)
      })
      migrateIntegrations()
      db.pragma('foreign_keys = ON')
      db.exec('CREATE INDEX IF NOT EXISTS idx_integrations_type ON integrations(type)')
      logger.info(TAG, 'integrations migration complete')
    }
  } catch (e) {
    logger.error(TAG, 'Failed to migrate integrations:', e)
  }

  // Add edges column to workflows table if missing (v1.3.0 migration)
  try {
    const wfCols = db.pragma('table_info(workflows)') as Array<{ name: string }>
    if (!wfCols.find(c => c.name === 'edges')) {
      db.exec("ALTER TABLE workflows ADD COLUMN edges TEXT DEFAULT '[]'")
    }
  } catch { /* ignore */ }

  // Create workflow_runs table if missing (v1.4.0 migration)
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS workflow_runs (
      id TEXT PRIMARY KEY,
      workflowId TEXT NOT NULL,
      workflowName TEXT NOT NULL,
      status TEXT DEFAULT 'running',
      stepsJson TEXT DEFAULT '[]',
      startedAt INTEGER,
      completedAt INTEGER
    )`)
    db.exec('CREATE INDEX IF NOT EXISTS idx_workflow_runs_workflow_id ON workflow_runs(workflowId)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_workflow_runs_started_at ON workflow_runs(startedAt)')
  } catch { /* ignore */ }

  // Create knowledge_items table if missing (v1.2.3 migration)
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS knowledge_items (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'user',
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    )`)
    db.exec('CREATE INDEX IF NOT EXISTS idx_knowledge_items_title ON knowledge_items(title)')
  } catch { /* ignore */ }

  // Create knowledge_chunks table if missing (v1.6.0 migration)
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS knowledge_chunks (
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
    )`)
    db.exec('CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_knowledge_id ON knowledge_chunks(knowledgeId)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_category ON knowledge_chunks(category)')
  } catch { /* ignore */ }

  return db
}

/**
 * Get the database instance (lazy singleton).
 */
export function getDb(): Database.Database {
  if (!db) {
    return initDatabase()
  }
  return db
}

/**
 * Close the database connection gracefully.
 */
export function closeDatabase(): void {
  if (db) {
    db.close()
    db = null
  }
}
