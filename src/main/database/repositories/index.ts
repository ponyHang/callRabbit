/**
 * GoRabbit Database Repositories
 *
 * Data access objects for all application entities.
 * Each repository uses parameterized queries to prevent SQL injection.
 */

import { v4 } from 'uuid'
import { getDb } from '../index'
import type {
  Conversation,
  ChatMessage,
  ChatMessagePage,
  AIProvider,
  Memory,
  MemoryLayer,
  Role,
  Integration,
  IntegrationType,
  IntegrationTargetType,
  ToolCallRecord,
  ToolCallStatus
} from '../../../shared/types'

export { PlanRepo } from './plan.repository'
export { WorkflowRepo } from './workflow.repository'
export { KnowledgeRepo } from './knowledge.repository'
export { PlatformRepo } from './platform.repository'

// ---------------------------------------------------------------------------
// ConversationRepo
// ---------------------------------------------------------------------------

export const ConversationRepo = {
  list(): Conversation[] {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM conversations ORDER BY updatedAt DESC')
      .all() as any[]
    return rows.map(r => ({
      ...r,
      autoOperate: r.autoOperate === 1
    })) as Conversation[]
  },

  getById(id: string): Conversation | undefined {
    const db = getDb()
    const row = db
      .prepare('SELECT * FROM conversations WHERE id = ?')
      .get(id) as any | undefined
    if (!row) return undefined
    return { ...row, autoOperate: row.autoOperate === 1 } as Conversation
  },

  create(
    title: string,
    roleId?: string,
    modelSelection?: Partial<Pick<Conversation, 'modelProvider' | 'modelName'>>
  ): Conversation {
    const db = getDb()
    const now = Date.now()
    const conversation: Conversation = {
      id: v4(),
      title,
      roleId,
      modelProvider: modelSelection?.modelProvider,
      modelName: modelSelection?.modelName,
      createdAt: now,
      updatedAt: now
    }
    db.prepare(
      `INSERT INTO conversations (id, title, roleId, modelProvider, modelName, createdAt, updatedAt)
       VALUES (@id, @title, @roleId, @modelProvider, @modelName, @createdAt, @updatedAt)`
    ).run({
      id: conversation.id,
      title: conversation.title,
      roleId: conversation.roleId ?? null,
      modelProvider: conversation.modelProvider ?? null,
      modelName: conversation.modelName ?? null,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt
    })
    return conversation
  },

  update(id: string, data: Partial<Pick<Conversation, 'title' | 'roleId' | 'modelProvider' | 'modelName'>>): void {
    const db = getDb()
    const existing = ConversationRepo.getById(id)
    if (!existing) {
      throw new Error(`Conversation not found: ${id}`)
    }

    const updated = {
      title: data.title ?? existing.title,
      roleId: data.roleId ?? existing.roleId ?? null,
      modelProvider: data.modelProvider ?? existing.modelProvider ?? null,
      modelName: data.modelName ?? existing.modelName ?? null,
      updatedAt: Date.now()
    }

    db.prepare(
      `UPDATE conversations
       SET title = @title, roleId = @roleId, modelProvider = @modelProvider,
           modelName = @modelName, updatedAt = @updatedAt
       WHERE id = @id`
    ).run({ id, ...updated })
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM conversations WHERE id = ?').run(id)
  },

  setAutoOperate(id: string, enabled: boolean): void {
    const db = getDb()
    db.prepare('UPDATE conversations SET autoOperate = ?, updatedAt = ? WHERE id = ?')
      .run(enabled ? 1 : 0, Date.now(), id)
  }
}

// ---------------------------------------------------------------------------
// MessageRepo
// ---------------------------------------------------------------------------

const MESSAGE_SELECT_COLUMNS =
  'id, conversationId, role, content, tokenCount, model, toolCalls, toolCallId, toolName, createdAt'

function compareMessageRowDesc(a: RawMessageRow, b: RawMessageRow): number {
  const byCreatedAt = b.createdAt - a.createdAt
  if (byCreatedAt !== 0) return byCreatedAt
  return b.id.localeCompare(a.id)
}

function compareMessageRowAsc(a: RawMessageRow, b: RawMessageRow): number {
  const byCreatedAt = a.createdAt - b.createdAt
  if (byCreatedAt !== 0) return byCreatedAt
  return a.id.localeCompare(b.id)
}

export const MessageRepo = {
  getByConversation(conversationId: string): ChatMessage[] {
    const db = getDb()
    const hotRows = db
      .prepare(
        `SELECT ${MESSAGE_SELECT_COLUMNS}
         FROM messages
         WHERE conversationId = ?
         ORDER BY createdAt ASC, id ASC`
      )
      .all(conversationId) as RawMessageRow[]

    const archivedRows = db
      .prepare(
        `SELECT ${MESSAGE_SELECT_COLUMNS}
         FROM messages_archive
         WHERE conversationId = ?
         ORDER BY createdAt ASC, id ASC`
      )
      .all(conversationId) as RawMessageRow[]

    return [...hotRows, ...archivedRows]
      .sort(compareMessageRowAsc)
      .map(deserializeMessage)
  },

  countByConversation(conversationId: string): number {
    const db = getDb()
    const hot = db
      .prepare('SELECT COUNT(1) AS count FROM messages WHERE conversationId = ?')
      .get(conversationId) as { count: number } | undefined
    const archived = db
      .prepare('SELECT COUNT(1) AS count FROM messages_archive WHERE conversationId = ?')
      .get(conversationId) as { count: number } | undefined
    return (hot?.count ?? 0) + (archived?.count ?? 0)
  },

  getRecentByConversation(conversationId: string, limit: number): ChatMessage[] {
    const db = getDb()
    const safeLimit = Math.max(1, Math.min(2000, Math.floor(limit)))

    const hotRows = db
      .prepare(
        `SELECT ${MESSAGE_SELECT_COLUMNS}
         FROM messages
         WHERE conversationId = ?
         ORDER BY createdAt DESC, id DESC
         LIMIT ?`
      )
      .all(conversationId, safeLimit) as RawMessageRow[]

    const missing = safeLimit - hotRows.length
    const archivedRows = missing > 0
      ? (db
          .prepare(
            `SELECT ${MESSAGE_SELECT_COLUMNS}
             FROM messages_archive
             WHERE conversationId = ?
             ORDER BY createdAt DESC, id DESC
             LIMIT ?`
          )
          .all(conversationId, missing) as RawMessageRow[])
      : []

    const rows = [...hotRows, ...archivedRows]
      .sort(compareMessageRowDesc)
      .slice(0, safeLimit)

    return rows.reverse().map(deserializeMessage)
  },

  getPageByConversation(
    conversationId: string,
    options?: { limit?: number; beforeCreatedAt?: number; beforeId?: string }
  ): ChatMessagePage {
    const db = getDb()
    const total = MessageRepo.countByConversation(conversationId)
    const limit = Math.max(1, Math.min(300, Math.floor(options?.limit ?? 120)))
    const beforeCreatedAt = options?.beforeCreatedAt
    const beforeId = options?.beforeId

    let hotRows: RawMessageRow[] = []
    let archivedRows: RawMessageRow[] = []
    if (typeof beforeCreatedAt === 'number' && beforeId) {
      hotRows = db
        .prepare(
          `SELECT ${MESSAGE_SELECT_COLUMNS}
           FROM messages
           WHERE conversationId = ?
             AND (createdAt < ? OR (createdAt = ? AND id < ?))
           ORDER BY createdAt DESC, id DESC
           LIMIT ?`
        )
        .all(conversationId, beforeCreatedAt, beforeCreatedAt, beforeId, limit) as RawMessageRow[]

      if (hotRows.length < limit) {
        archivedRows = db
          .prepare(
            `SELECT ${MESSAGE_SELECT_COLUMNS}
             FROM messages_archive
             WHERE conversationId = ?
               AND (createdAt < ? OR (createdAt = ? AND id < ?))
             ORDER BY createdAt DESC, id DESC
             LIMIT ?`
          )
          .all(conversationId, beforeCreatedAt, beforeCreatedAt, beforeId, limit - hotRows.length) as RawMessageRow[]
      }
    } else {
      hotRows = db
        .prepare(
          `SELECT ${MESSAGE_SELECT_COLUMNS}
           FROM messages
           WHERE conversationId = ?
           ORDER BY createdAt DESC, id DESC
           LIMIT ?`
        )
        .all(conversationId, limit) as RawMessageRow[]

      if (hotRows.length < limit) {
        archivedRows = db
          .prepare(
            `SELECT ${MESSAGE_SELECT_COLUMNS}
             FROM messages_archive
             WHERE conversationId = ?
             ORDER BY createdAt DESC, id DESC
             LIMIT ?`
          )
          .all(conversationId, limit - hotRows.length) as RawMessageRow[]
      }
    }

    const rows = [...hotRows, ...archivedRows]
      .sort(compareMessageRowDesc)
      .slice(0, limit)

    const items = rows.reverse().map(deserializeMessage)
    const oldest = rows[rows.length - 1]

    const hotHasMore = oldest
      ? Boolean(db
        .prepare(
          `SELECT 1
           FROM messages
           WHERE conversationId = ?
             AND (createdAt < ? OR (createdAt = ? AND id < ?))
           LIMIT 1`
        )
        .get(conversationId, oldest.createdAt, oldest.createdAt, oldest.id))
      : false

    const archivedHasMore = oldest
      ? Boolean(db
        .prepare(
          `SELECT 1
           FROM messages_archive
           WHERE conversationId = ?
             AND (createdAt < ? OR (createdAt = ? AND id < ?))
           LIMIT 1`
        )
        .get(conversationId, oldest.createdAt, oldest.createdAt, oldest.id))
      : false

    const hasMore = hotHasMore || archivedHasMore

    return {
      items,
      hasMore,
      total,
      loaded: items.length,
      nextCursor: oldest ? { createdAt: oldest.createdAt, id: oldest.id } : undefined
    }
  },

  create(msg: Omit<ChatMessage, 'id'>): ChatMessage {
    const db = getDb()
    const message: ChatMessage = {
      id: v4(),
      ...msg
    }
    db.prepare(
      `INSERT INTO messages (id, conversationId, role, content, tokenCount, model, toolCalls, toolCallId, toolName, createdAt)
       VALUES (@id, @conversationId, @role, @content, @tokenCount, @model, @toolCalls, @toolCallId, @toolName, @createdAt)`
    ).run({
      id: message.id,
      conversationId: message.conversationId,
      role: message.role,
      content: message.content,
      tokenCount: message.tokenCount ?? null,
      model: message.model ?? null,
      toolCalls: message.toolCalls ? JSON.stringify(message.toolCalls) : null,
      toolCallId: message.toolCallId ?? null,
      toolName: message.toolName ?? null,
      createdAt: message.createdAt
    })
    return message
  },

  archiveOverflowByConversation(
    conversationId: string,
    options?: { keepRecent?: number; triggerAbove?: number; maxMove?: number }
  ): number {
    const db = getDb()
    const keepRecent = Math.max(100, Math.min(20_000, Math.floor(options?.keepRecent ?? 1200)))
    const triggerAbove = Math.max(keepRecent, Math.floor(options?.triggerAbove ?? keepRecent + 300))
    const maxMove = Math.max(1, Math.min(10_000, Math.floor(options?.maxMove ?? 1200)))

    const hotCount = (db
      .prepare('SELECT COUNT(1) AS count FROM messages WHERE conversationId = ?')
      .get(conversationId) as { count: number } | undefined)?.count ?? 0
    if (hotCount <= triggerAbove) return 0

    const moveCount = Math.min(maxMove, hotCount - keepRecent)
    if (moveCount <= 0) return 0

    const archivedAt = Date.now()
    const moved = db.transaction(() => {
      db.prepare(
        `INSERT OR IGNORE INTO messages_archive
         (id, conversationId, role, content, tokenCount, model, toolCalls, toolCallId, toolName, createdAt, archivedAt)
         SELECT id, conversationId, role, content, tokenCount, model, toolCalls, toolCallId, toolName, createdAt, ?
         FROM messages
         WHERE conversationId = ?
         ORDER BY createdAt ASC, id ASC
         LIMIT ?`
      ).run(archivedAt, conversationId, moveCount)

      const result = db
        .prepare(
          `DELETE FROM messages
           WHERE id IN (
             SELECT id
             FROM messages
             WHERE conversationId = ?
             ORDER BY createdAt ASC, id ASC
             LIMIT ?
           )`
        )
        .run(conversationId, moveCount)

      return result.changes
    })()

    return moved
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM messages WHERE id = ?').run(id)
    db.prepare('DELETE FROM messages_archive WHERE id = ?').run(id)
  },

  deleteByConversation(conversationId: string): void {
    const db = getDb()
    db.prepare('DELETE FROM messages WHERE conversationId = ?').run(conversationId)
    db.prepare('DELETE FROM messages_archive WHERE conversationId = ?').run(conversationId)
  }
}

interface RawMessageRow {
  id: string
  conversationId: string
  role: string
  content: string
  tokenCount: number | null
  model: string | null
  toolCalls: string | null
  toolCallId: string | null
  toolName: string | null
  createdAt: number
}

function deserializeMessage(row: RawMessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role as ChatMessage['role'],
    content: row.content,
    tokenCount: row.tokenCount ?? undefined,
    model: row.model ?? undefined,
    toolCalls: row.toolCalls ? JSON.parse(row.toolCalls) : undefined,
    toolCallId: row.toolCallId ?? undefined,
    toolName: row.toolName ?? undefined,
    createdAt: row.createdAt
  }
}

// ---------------------------------------------------------------------------
// ModelProviderRepo
// ---------------------------------------------------------------------------

export const ModelProviderRepo = {
  list(): AIProvider[] {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM model_providers ORDER BY createdAt ASC')
      .all() as RawModelProviderRow[]
    return rows.map(deserializeProvider)
  },

  getById(id: string): AIProvider | undefined {
    const db = getDb()
    const row = db
      .prepare('SELECT * FROM model_providers WHERE id = ?')
      .get(id) as RawModelProviderRow | undefined
    return row ? deserializeProvider(row) : undefined
  },

  create(provider: Omit<AIProvider, 'id'>): AIProvider {
    const db = getDb()
    const now = Date.now()
    const record: AIProvider = {
      id: v4(),
      ...provider
    }
    db.prepare(
      `INSERT INTO model_providers (id, name, type, baseUrl, apiKey, models, isActive, createdAt, updatedAt)
       VALUES (@id, @name, @type, @baseUrl, @apiKey, @models, @isActive, @createdAt, @updatedAt)`
    ).run({
      id: record.id,
      name: record.name,
      type: record.type,
      baseUrl: record.baseUrl,
      apiKey: record.apiKey,
      models: JSON.stringify(record.models),
      isActive: record.isActive ? 1 : 0,
      createdAt: now,
      updatedAt: now
    })
    return record
  },

  update(provider: AIProvider): void {
    const db = getDb()
    db.prepare(
      `UPDATE model_providers
       SET name = @name, type = @type, baseUrl = @baseUrl, apiKey = @apiKey,
           models = @models, isActive = @isActive, updatedAt = @updatedAt
       WHERE id = @id`
    ).run({
      id: provider.id,
      name: provider.name,
      type: provider.type,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      models: JSON.stringify(provider.models),
      isActive: provider.isActive ? 1 : 0,
      updatedAt: Date.now()
    })
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM model_providers WHERE id = ?').run(id)
  }
}

/** Raw row shape from SQLite before deserialization */
interface RawModelProviderRow {
  id: string
  name: string
  type: 'openai' | 'claude' | 'deepseek' | 'ollama' | 'custom'
  baseUrl: string
  apiKey: string
  models: string
  isActive: number
  createdAt: number
  updatedAt: number
}

function deserializeProvider(row: RawModelProviderRow): AIProvider {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    baseUrl: row.baseUrl,
    apiKey: row.apiKey,
    models: JSON.parse(row.models) as string[],
    isActive: row.isActive === 1
  }
}

// ---------------------------------------------------------------------------
// MemoryRepo
// ---------------------------------------------------------------------------

export const MemoryRepo = {
  getAll(): Memory[] {
    const db = getDb()
    return db
      .prepare('SELECT * FROM memories ORDER BY createdAt DESC')
      .all() as Memory[]
  },

  getRuntimeContext(limit: number = 10): Memory[] {
    const db = getDb()
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)))
    return db
      .prepare(
        `SELECT *
         FROM memories
         WHERE layer IN ('semantic', 'user_profile', 'global')
         ORDER BY COALESCE(relevanceScore, 0) DESC, updatedAt DESC
         LIMIT ?`
      )
      .all(safeLimit) as Memory[]
  },

  getByLayer(layer: MemoryLayer): Memory[] {
    const db = getDb()
    return db
      .prepare('SELECT * FROM memories WHERE layer = ? ORDER BY createdAt DESC')
      .all(layer) as Memory[]
  },

  search(query: string): Memory[] {
    const db = getDb()
    const pattern = `%${query}%`
    return db
      .prepare(
        `SELECT * FROM memories
         WHERE content LIKE ? OR key LIKE ?
         ORDER BY relevanceScore DESC, createdAt DESC`
      )
      .all(pattern, pattern) as Memory[]
  },

  create(memory: Omit<Memory, 'id'>): Memory {
    const db = getDb()
    const record: Memory = {
      id: v4(),
      ...memory
    }
    db.prepare(
      `INSERT INTO memories (id, layer, key, content, source, conversationId, relevanceScore, createdAt, updatedAt, expiresAt)
       VALUES (@id, @layer, @key, @content, @source, @conversationId, @relevanceScore, @createdAt, @updatedAt, @expiresAt)`
    ).run({
      id: record.id,
      layer: record.layer,
      key: record.key,
      content: record.content,
      source: record.source ?? null,
      conversationId: record.conversationId ?? null,
      relevanceScore: record.relevanceScore ?? null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      expiresAt: record.expiresAt ?? null
    })
    return record
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM memories WHERE id = ?').run(id)
  },

  clearLayer(layer: MemoryLayer): void {
    const db = getDb()
    db.prepare('DELETE FROM memories WHERE layer = ?').run(layer)
  }
}

// ---------------------------------------------------------------------------
// RoleRepo
// ---------------------------------------------------------------------------

export const RoleRepo = {
  list(): Role[] {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM roles ORDER BY createdAt ASC')
      .all() as RawRoleRow[]
    return rows.map(deserializeRole)
  },

  getById(id: string): Role | undefined {
    const db = getDb()
    const row = db
      .prepare('SELECT * FROM roles WHERE id = ?')
      .get(id) as RawRoleRow | undefined
    return row ? deserializeRole(row) : undefined
  },

  create(role: Omit<Role, 'id' | 'createdAt' | 'updatedAt'>): Role {
    const db = getDb()
    const now = Date.now()
    const record: Role = {
      id: v4(),
      ...role,
      createdAt: now,
      updatedAt: now
    }
    db.prepare(
      `INSERT INTO roles (id, name, description, systemPrompt, icon, isBuiltin, variables, createdAt, updatedAt)
       VALUES (@id, @name, @description, @systemPrompt, @icon, @isBuiltin, @variables, @createdAt, @updatedAt)`
    ).run({
      id: record.id,
      name: record.name,
      description: record.description,
      systemPrompt: record.systemPrompt,
      icon: record.icon ?? null,
      isBuiltin: record.isBuiltin ? 1 : 0,
      variables: JSON.stringify(record.variables ?? {}),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt
    })
    return record
  },

  update(role: Role): void {
    const db = getDb()
    db.prepare(
      `UPDATE roles
       SET name = @name, description = @description, systemPrompt = @systemPrompt,
           icon = @icon, isBuiltin = @isBuiltin, variables = @variables, updatedAt = @updatedAt
       WHERE id = @id`
    ).run({
      id: role.id,
      name: role.name,
      description: role.description,
      systemPrompt: role.systemPrompt,
      icon: role.icon ?? null,
      isBuiltin: role.isBuiltin ? 1 : 0,
      variables: JSON.stringify(role.variables ?? {}),
      updatedAt: Date.now()
    })
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM roles WHERE id = ?').run(id)
  },

  getBuiltins(): Role[] {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM roles WHERE isBuiltin = 1 ORDER BY createdAt ASC')
      .all() as RawRoleRow[]
    return rows.map(deserializeRole)
  }
}

/** Raw row shape from SQLite before deserialization */
interface RawRoleRow {
  id: string
  name: string
  description: string
  systemPrompt: string
  icon: string | null
  isBuiltin: number
  variables: string
  createdAt: number
  updatedAt: number
}

function deserializeRole(row: RawRoleRow): Role {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    systemPrompt: row.systemPrompt,
    icon: row.icon ?? undefined,
    isBuiltin: row.isBuiltin === 1,
    variables: JSON.parse(row.variables) as Record<string, string>,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

// ---------------------------------------------------------------------------
// IntegrationRepo
// ---------------------------------------------------------------------------

export const IntegrationRepo = {
  list(): Integration[] {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM integrations ORDER BY createdAt ASC')
      .all() as RawIntegrationRow[]
    return rows.map(deserializeIntegration)
  },

  getById(id: string): Integration | undefined {
    const db = getDb()
    const row = db
      .prepare('SELECT * FROM integrations WHERE id = ?')
      .get(id) as RawIntegrationRow | undefined
    return row ? deserializeIntegration(row) : undefined
  },

  create(integration: Omit<Integration, 'id' | 'createdAt' | 'updatedAt'>): Integration {
    const db = getDb()
    const now = Date.now()
    const record: Integration = {
      id: v4(),
      ...integration,
      createdAt: now,
      updatedAt: now
    }
    db.prepare(
      `INSERT INTO integrations (id, type, name, webhookUrl, secret, outboundUrl, robotCode, lastOpenConversationId, defaultTargetId, defaultTargetType, isActive, agentId, lastTestedAt, lastStatus, createdAt, updatedAt)
       VALUES (@id, @type, @name, @webhookUrl, @secret, @outboundUrl, @robotCode, @lastOpenConversationId, @defaultTargetId, @defaultTargetType, @isActive, @agentId, @lastTestedAt, @lastStatus, @createdAt, @updatedAt)`
    ).run({
      id: record.id,
      type: record.type,
      name: record.name,
      webhookUrl: record.webhookUrl,
      secret: record.secret ?? null,
      outboundUrl: record.outboundUrl ?? null,
      robotCode: record.robotCode ?? null,
      lastOpenConversationId: record.lastOpenConversationId ?? null,
      defaultTargetId: record.defaultTargetId ?? null,
      defaultTargetType: record.defaultTargetType ?? null,
      isActive: record.isActive ? 1 : 0,
      agentId: record.agentId ?? null,
      lastTestedAt: record.lastTestedAt ?? null,
      lastStatus: record.lastStatus ?? null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt
    })
    return record
  },

  update(integration: Integration): void {
    const db = getDb()
    db.prepare(
      `UPDATE integrations
       SET type = @type, name = @name, webhookUrl = @webhookUrl, secret = @secret,
           outboundUrl = @outboundUrl, robotCode = @robotCode, lastOpenConversationId = @lastOpenConversationId,
            defaultTargetId = @defaultTargetId, defaultTargetType = @defaultTargetType, isActive = @isActive, agentId = @agentId,
           lastTestedAt = @lastTestedAt, lastStatus = @lastStatus, updatedAt = @updatedAt
       WHERE id = @id`
    ).run({
      id: integration.id,
      type: integration.type,
      name: integration.name,
      webhookUrl: integration.webhookUrl,
      secret: integration.secret ?? null,
      outboundUrl: integration.outboundUrl ?? null,
      robotCode: integration.robotCode ?? null,
      lastOpenConversationId: integration.lastOpenConversationId ?? null,
      defaultTargetId: integration.defaultTargetId ?? null,
      defaultTargetType: integration.defaultTargetType ?? null,
      isActive: integration.isActive ? 1 : 0,
      agentId: integration.agentId ?? null,
      lastTestedAt: integration.lastTestedAt ?? null,
      lastStatus: integration.lastStatus ?? null,
      updatedAt: Date.now()
    })
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM integrations WHERE id = ?').run(id)
  }
}

/** Raw row shape from SQLite before deserialization */
interface RawIntegrationRow {
  id: string
  type: IntegrationType
  name: string
  webhookUrl: string
  secret: string | null
  outboundUrl: string | null
  robotCode: string | null
  lastOpenConversationId: string | null
  defaultTargetId: string | null
  defaultTargetType: IntegrationTargetType | null
  isActive: number
  agentId: string | null
  lastTestedAt: number | null
  lastStatus: string | null
  createdAt: number
  updatedAt: number
}

function deserializeIntegration(row: RawIntegrationRow): Integration {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    webhookUrl: row.webhookUrl,
    secret: row.secret ?? undefined,
    outboundUrl: row.outboundUrl ?? undefined,
    robotCode: row.robotCode ?? undefined,
    lastOpenConversationId: row.lastOpenConversationId ?? undefined,
    defaultTargetId: row.defaultTargetId ?? undefined,
    defaultTargetType: row.defaultTargetType ?? undefined,
    isActive: row.isActive === 1,
    agentId: row.agentId ?? undefined,
    lastTestedAt: row.lastTestedAt ?? undefined,
    lastStatus: (row.lastStatus as Integration['lastStatus']) ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

// ---------------------------------------------------------------------------
// ToolCallRepo
// ---------------------------------------------------------------------------

export const ToolCallRepo = {
  create(record: Omit<ToolCallRecord, 'id'>): ToolCallRecord {
    const db = getDb()
    const entry: ToolCallRecord = { id: v4(), ...record }
    db.prepare(
      `INSERT INTO tool_calls (id, conversationId, messageId, toolName, arguments, status, output, error, durationMs, createdAt)
       VALUES (@id, @conversationId, @messageId, @toolName, @arguments, @status, @output, @error, @durationMs, @createdAt)`
    ).run({
      id: entry.id,
      conversationId: entry.conversationId,
      messageId: entry.messageId ?? null,
      toolName: entry.toolName,
      arguments: entry.arguments,
      status: entry.status,
      output: entry.output ?? null,
      error: entry.error ?? null,
      durationMs: entry.durationMs ?? null,
      createdAt: entry.createdAt
    })
    return entry
  },

  updateStatus(id: string, status: ToolCallStatus, output?: string, error?: string, durationMs?: number): void {
    const db = getDb()
    db.prepare(
      `UPDATE tool_calls SET status = @status, output = @output, error = @error, durationMs = @durationMs WHERE id = @id`
    ).run({
      id,
      status,
      output: output ?? null,
      error: error ?? null,
      durationMs: durationMs ?? null
    })
  },

  getByConversation(conversationId: string): ToolCallRecord[] {
    const db = getDb()
    return db
      .prepare('SELECT * FROM tool_calls WHERE conversationId = ? ORDER BY createdAt ASC')
      .all(conversationId) as ToolCallRecord[]
  },

  getRecent(limit: number = 50): ToolCallRecord[] {
    const db = getDb()
    return db
      .prepare('SELECT * FROM tool_calls ORDER BY createdAt DESC LIMIT ?')
      .all(limit) as ToolCallRecord[]
  }
}
