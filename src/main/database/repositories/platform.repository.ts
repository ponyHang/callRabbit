import { v4 } from 'uuid'
import { getDb } from '../index'
import type { Platform } from '../../../shared/types'

export const PlatformRepo = {
  list(): Platform[] {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM platforms ORDER BY createdAt DESC')
      .all() as any[]

    return rows.map(row => ({
      ...row,
      config: JSON.parse(row.config || '{}')
    }))
  },

  getById(id: string): Platform | null {
    const db = getDb()
    const row = db
      .prepare('SELECT * FROM platforms WHERE id = ?')
      .get(id) as any | undefined

    if (!row) return null

    return {
      ...row,
      config: JSON.parse(row.config || '{}')
    }
  },

  getByName(name: string): Platform | null {
    const db = getDb()
    const row = db
      .prepare('SELECT * FROM platforms WHERE name = ?')
      .get(name) as any | undefined

    if (!row) return null

    return {
      ...row,
      config: JSON.parse(row.config || '{}')
    }
  },

  create(data: Omit<Platform, 'id' | 'createdAt' | 'updatedAt'>): Platform {
    const db = getDb()
    const now = Date.now()
    const platform: Platform = {
      id: v4(),
      ...data,
      config: data.config || {},
      createdAt: now,
      updatedAt: now
    }

    db.prepare(
      `INSERT INTO platforms (
        id, name, displayName, description, icon, website,
        apiEndpoint, apiKey, status, config, installedAt,
        createdAt, updatedAt
      ) VALUES (
        @id, @name, @displayName, @description, @icon, @website,
        @apiEndpoint, @apiKey, @status, @config, @installedAt,
        @createdAt, @updatedAt
      )`
    ).run({
      ...platform,
      description: platform.description ?? null,
      icon: platform.icon ?? null,
      website: platform.website ?? null,
      apiEndpoint: platform.apiEndpoint ?? null,
      apiKey: platform.apiKey ?? null,
      installedAt: platform.installedAt ?? null,
      config: JSON.stringify(platform.config)
    })

    return platform
  },

  update(id: string, data: Partial<Omit<Platform, 'id' | 'createdAt' | 'updatedAt'>>): void {
    const db = getDb()
    const now = Date.now()

    const updates: string[] = []
    const params: Record<string, any> = { id, updatedAt: now }

    if (data.name !== undefined) {
      updates.push('name = @name')
      params.name = data.name
    }
    if (data.displayName !== undefined) {
      updates.push('displayName = @displayName')
      params.displayName = data.displayName
    }
    if (data.description !== undefined) {
      updates.push('description = @description')
      params.description = data.description
    }
    if (data.icon !== undefined) {
      updates.push('icon = @icon')
      params.icon = data.icon
    }
    if (data.website !== undefined) {
      updates.push('website = @website')
      params.website = data.website
    }
    if (data.apiEndpoint !== undefined) {
      updates.push('apiEndpoint = @apiEndpoint')
      params.apiEndpoint = data.apiEndpoint
    }
    if (data.apiKey !== undefined) {
      updates.push('apiKey = @apiKey')
      params.apiKey = data.apiKey
    }
    if (data.status !== undefined) {
      updates.push('status = @status')
      params.status = data.status
    }
    if (data.config !== undefined) {
      updates.push('config = @config')
      params.config = JSON.stringify(data.config)
    }
    if (data.installedAt !== undefined) {
      updates.push('installedAt = @installedAt')
      params.installedAt = data.installedAt
    }

    if (updates.length === 0) return

    updates.push('updatedAt = @updatedAt')

    db.prepare(
      `UPDATE platforms SET ${updates.join(', ')} WHERE id = @id`
    ).run(params)
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM platforms WHERE id = ?').run(id)
  }
}
