import { v4 } from 'uuid'
import { getDb } from '../index'
import type { WorkflowStepEvent } from '../../../shared/types'

export interface WorkflowRun {
  id: string
  workflowId: string
  workflowName: string
  status: 'running' | 'completed' | 'failed'
  steps: WorkflowStepEvent[]
  startedAt: number
  completedAt?: number
}

function deserialize(row: any): WorkflowRun {
  return {
    id: row.id,
    workflowId: row.workflowId,
    workflowName: row.workflowName,
    status: row.status,
    steps: JSON.parse(row.stepsJson ?? '[]'),
    startedAt: row.startedAt,
    completedAt: row.completedAt ?? undefined
  }
}

export const WorkflowRunRepo = {
  create(workflowId: string, workflowName: string): WorkflowRun {
    const db = getDb()
    const run: WorkflowRun = {
      id: v4(),
      workflowId,
      workflowName,
      status: 'running',
      steps: [],
      startedAt: Date.now()
    }
    db.prepare(
      `INSERT INTO workflow_runs (id, workflowId, workflowName, status, stepsJson, startedAt)
       VALUES (@id, @workflowId, @workflowName, @status, @stepsJson, @startedAt)`
    ).run({
      id: run.id,
      workflowId: run.workflowId,
      workflowName: run.workflowName,
      status: run.status,
      stepsJson: '[]',
      startedAt: run.startedAt
    })
    return run
  },

  update(id: string, status: WorkflowRun['status'], steps: WorkflowStepEvent[]): void {
    const db = getDb()
    db.prepare(
      `UPDATE workflow_runs SET status = @status, stepsJson = @stepsJson, completedAt = @completedAt WHERE id = @id`
    ).run({
      id,
      status,
      stepsJson: JSON.stringify(steps),
      completedAt: status !== 'running' ? Date.now() : null
    })
  },

  listByWorkflow(workflowId: string, limit = 20): WorkflowRun[] {
    const db = getDb()
    const rows = db.prepare(
      `SELECT * FROM workflow_runs WHERE workflowId = ? ORDER BY startedAt DESC LIMIT ?`
    ).all(workflowId, limit) as any[]
    return rows.map(deserialize)
  },

  listAll(limit = 50): WorkflowRun[] {
    const db = getDb()
    const rows = db.prepare(
      `SELECT * FROM workflow_runs ORDER BY startedAt DESC LIMIT ?`
    ).all(limit) as any[]
    return rows.map(deserialize)
  },

  deleteAll(): void {
    const db = getDb()
    db.prepare('DELETE FROM workflow_runs').run()
  }
}
