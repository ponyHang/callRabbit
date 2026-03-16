import { v4 } from 'uuid'
import { getDb } from '../index'
import type { Workflow } from '../../../shared/types'

function deserialize(row: any): Workflow {
  return {
    ...row,
    nodes: JSON.parse(row.nodes ?? '[]'),
    edges: JSON.parse(row.edges ?? '[]'),
    isEnabled: row.isEnabled === 1
  } as Workflow
}

export const WorkflowRepo = {
  list(): Workflow[] {
    const db = getDb()
    const rows = db.prepare('SELECT * FROM workflows ORDER BY createdAt ASC').all() as any[]
    return rows.map(deserialize)
  },

  getById(id: string): Workflow | null {
    const db = getDb()
    const row = db.prepare('SELECT * FROM workflows WHERE id = ?').get(id) as any
    if (!row) return null
    return deserialize(row)
  },

  create(data: Omit<Workflow, 'id' | 'createdAt' | 'updatedAt'>): Workflow {
    const db = getDb()
    const now = Date.now()
    const record: Workflow = { id: v4(), ...data, createdAt: now, updatedAt: now }
    db.prepare(
      `INSERT INTO workflows (id, name, description, nodes, edges, isEnabled, createdAt, updatedAt)
       VALUES (@id, @name, @description, @nodes, @edges, @isEnabled, @createdAt, @updatedAt)`
    ).run({
      id: record.id,
      name: record.name,
      description: record.description,
      nodes: JSON.stringify(record.nodes),
      edges: JSON.stringify(record.edges ?? []),
      isEnabled: record.isEnabled ? 1 : 0,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt
    })
    return record
  },

  update(workflow: Workflow): void {
    const db = getDb()
    db.prepare(
      `UPDATE workflows SET name = @name, description = @description, nodes = @nodes, edges = @edges, isEnabled = @isEnabled, updatedAt = @updatedAt WHERE id = @id`
    ).run({
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      nodes: JSON.stringify(workflow.nodes),
      edges: JSON.stringify(workflow.edges ?? []),
      isEnabled: workflow.isEnabled ? 1 : 0,
      updatedAt: Date.now()
    })
  },

  delete(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM workflows WHERE id = ?').run(id)
  }
}
