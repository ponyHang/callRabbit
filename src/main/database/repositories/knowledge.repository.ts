import { v4 } from 'uuid'
import { getDb } from '../index'
import type { KnowledgeItem } from '../../../shared/types'
import { cosineSimilarity, vectorizeText } from '../../services/knowledge/knowledge-vector'

interface KnowledgeChunkInsert {
  chunkIndex: number
  category: string
  content: string
  tokenCount: number
  vector: number[]
}

interface RawKnowledgeChunkRow {
  knowledgeId: string
  category: string
  content: string
  vector: string
}

interface RawVectorHit extends RawKnowledgeChunkRow {
  id: string
  title: string
  itemContent: string
  tags: string
  source: string
  createdAt: number
  updatedAt: number
}

export interface KnowledgeVectorSearchHit {
  item: KnowledgeItem
  score: number
  snippet: string
  category: string
}

function parseVector(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map((v: any) => Number(v) || 0) : []
  } catch {
    return []
  }
}

function normalizeTags(tags: string): string {
  return tags
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean)
    .join(', ')
}

export const KnowledgeRepo = {
  list(): KnowledgeItem[] {
    const db = getDb()
    return db
      .prepare('SELECT * FROM knowledge_items ORDER BY updatedAt DESC')
      .all() as KnowledgeItem[]
  },

  getById(id: string): KnowledgeItem | null {
    const db = getDb()
    return (db.prepare('SELECT * FROM knowledge_items WHERE id = ?').get(id) as KnowledgeItem | undefined) ?? null
  },

  create(data: Pick<KnowledgeItem, 'title' | 'content' | 'tags' | 'source'>): KnowledgeItem {
    const db = getDb()
    const now = Date.now()
    const item: KnowledgeItem = {
      id: v4(),
      title: data.title,
      content: data.content,
      tags: normalizeTags(data.tags ?? ''),
      source: data.source ?? 'user',
      createdAt: now,
      updatedAt: now
    }
    db.prepare(
      `INSERT INTO knowledge_items (id, title, content, tags, source, createdAt, updatedAt)
       VALUES (@id, @title, @content, @tags, @source, @createdAt, @updatedAt)`
    ).run(item)
    return item
  },

  upsertByTitleAndSource(data: Pick<KnowledgeItem, 'title' | 'content' | 'tags' | 'source'>): KnowledgeItem {
    const db = getDb()
    const existing = db
      .prepare('SELECT * FROM knowledge_items WHERE title = ? AND source = ? LIMIT 1')
      .get(data.title, data.source) as KnowledgeItem | undefined

    if (!existing) {
      return KnowledgeRepo.create(data)
    }

    const updatedAt = Date.now()
    db.prepare(
      `UPDATE knowledge_items
       SET content = @content, tags = @tags, updatedAt = @updatedAt
       WHERE id = @id`
    ).run({
      id: existing.id,
      content: data.content,
      tags: normalizeTags(data.tags ?? ''),
      updatedAt
    })

    return {
      ...existing,
      content: data.content,
      tags: normalizeTags(data.tags ?? ''),
      updatedAt
    }
  },

  update(item: KnowledgeItem): void {
    const db = getDb()
    db.prepare(
      `UPDATE knowledge_items SET title = @title, content = @content, tags = @tags, updatedAt = @updatedAt WHERE id = @id`
    ).run({
      id: item.id,
      title: item.title,
      content: item.content,
      tags: normalizeTags(item.tags),
      updatedAt: Date.now()
    })
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM knowledge_chunks WHERE knowledgeId = ?').run(id)
    db.prepare('DELETE FROM knowledge_items WHERE id = ?').run(id)
  },

  replaceChunks(knowledgeId: string, chunks: KnowledgeChunkInsert[], sourceFilePath?: string): void {
    const db = getDb()
    const run = db.transaction(() => {
      db.prepare('DELETE FROM knowledge_chunks WHERE knowledgeId = ?').run(knowledgeId)
      const stmt = db.prepare(
        `INSERT INTO knowledge_chunks
          (id, knowledgeId, sourceFilePath, chunkIndex, category, content, tokenCount, vector, createdAt)
         VALUES
          (@id, @knowledgeId, @sourceFilePath, @chunkIndex, @category, @content, @tokenCount, @vector, @createdAt)`
      )
      const now = Date.now()
      for (const chunk of chunks) {
        stmt.run({
          id: v4(),
          knowledgeId,
          sourceFilePath: sourceFilePath ?? null,
          chunkIndex: chunk.chunkIndex,
          category: chunk.category || 'general',
          content: chunk.content,
          tokenCount: chunk.tokenCount,
          vector: JSON.stringify(chunk.vector ?? []),
          createdAt: now
        })
      }
    })
    run()
  },

  search(query: string): KnowledgeItem[] {
    const db = getDb()
    const pattern = `%${query}%`
    return db
      .prepare(
        `SELECT * FROM knowledge_items
         WHERE title LIKE ? OR content LIKE ? OR tags LIKE ?
         ORDER BY updatedAt DESC LIMIT 20`
      )
      .all(pattern, pattern, pattern) as KnowledgeItem[]
  },

  searchByVector(query: string, limit = 10): KnowledgeVectorSearchHit[] {
    const db = getDb()
    const queryVector = vectorizeText(query)
    if (queryVector.length === 0) return []

    const rows = db
      .prepare(
        `SELECT
           ki.id,
           ki.title,
           ki.content AS itemContent,
           ki.tags,
           ki.source,
           ki.createdAt,
           ki.updatedAt,
           kc.knowledgeId,
           kc.category,
           kc.content,
           kc.vector
         FROM knowledge_chunks kc
         JOIN knowledge_items ki ON ki.id = kc.knowledgeId
         ORDER BY kc.createdAt DESC
         LIMIT 1600`
      )
      .all() as RawVectorHit[]

    const bestByKnowledgeId = new Map<string, KnowledgeVectorSearchHit>()

    for (const row of rows) {
      const vector = parseVector(row.vector)
      if (vector.length === 0) continue
      const score = cosineSimilarity(queryVector, vector)
      if (!Number.isFinite(score) || score <= 0) continue

      const existing = bestByKnowledgeId.get(row.knowledgeId)
      if (existing && existing.score >= score) continue

      const item: KnowledgeItem = {
        id: row.id,
        title: row.title,
        content: row.itemContent,
        tags: row.tags,
        source: row.source,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt
      }

      bestByKnowledgeId.set(row.knowledgeId, {
        item,
        score,
        snippet: row.content.length > 400 ? `${row.content.slice(0, 400)}...` : row.content,
        category: row.category || 'general'
      })
    }

    return Array.from(bestByKnowledgeId.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(1, limit))
  },

  countChunksByCategory(): Record<string, number> {
    const db = getDb()
    const rows = db
      .prepare('SELECT category, COUNT(1) AS count FROM knowledge_chunks GROUP BY category')
      .all() as Array<{ category: string; count: number }>
    const result: Record<string, number> = {}
    for (const row of rows) {
      result[row.category || 'general'] = Number(row.count) || 0
    }
    return result
  },

  getChunksByKnowledgeId(knowledgeId: string): RawKnowledgeChunkRow[] {
    const db = getDb()
    return db
      .prepare(
        `SELECT knowledgeId, category, content, vector
         FROM knowledge_chunks
         WHERE knowledgeId = ?
         ORDER BY chunkIndex ASC`
      )
      .all(knowledgeId) as RawKnowledgeChunkRow[]
  }
}
