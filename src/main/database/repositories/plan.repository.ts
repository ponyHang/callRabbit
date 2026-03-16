import { getDb } from '../index'
import type { TaskPlan } from '../../../shared/types'

export const PlanRepo = {
  create(plan: TaskPlan): TaskPlan {
    const db = getDb()
    db.prepare(
      `INSERT INTO task_plans (id, conversationId, userRequest, steps, status, createdAt, completedAt)
       VALUES (@id, @conversationId, @userRequest, @steps, @status, @createdAt, @completedAt)`
    ).run({
      id: plan.id,
      conversationId: plan.conversationId,
      userRequest: plan.userRequest,
      steps: JSON.stringify(plan.steps),
      status: plan.status,
      createdAt: plan.createdAt,
      completedAt: plan.completedAt ?? null
    })
    return plan
  },

  update(id: string, data: Partial<Pick<TaskPlan, 'steps' | 'status' | 'completedAt'>>): void {
    const db = getDb()
    const existing = PlanRepo.getById(id)
    if (!existing) return
    db.prepare(
      `UPDATE task_plans SET steps = @steps, status = @status, completedAt = @completedAt WHERE id = @id`
    ).run({
      id,
      steps: JSON.stringify(data.steps ?? existing.steps),
      status: data.status ?? existing.status,
      completedAt: data.completedAt ?? existing.completedAt ?? null
    })
  },

  getById(id: string): TaskPlan | null {
    const db = getDb()
    const row = db.prepare('SELECT * FROM task_plans WHERE id = ?').get(id) as any
    if (!row) return null
    return { ...row, steps: JSON.parse(row.steps) } as TaskPlan
  },

  getByConversation(conversationId: string): TaskPlan[] {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM task_plans WHERE conversationId = ? ORDER BY createdAt DESC')
      .all(conversationId) as any[]
    return rows.map(r => ({ ...r, steps: JSON.parse(r.steps) }) as TaskPlan)
  },

  listActive(): TaskPlan[] {
    const db = getDb()
    const rows = db
      .prepare("SELECT * FROM task_plans WHERE status IN ('planning','executing') ORDER BY createdAt DESC")
      .all() as any[]
    return rows.map(r => ({ ...r, steps: JSON.parse(r.steps) }) as TaskPlan)
  },

  listAll(): TaskPlan[] {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM task_plans ORDER BY createdAt DESC')
      .all() as any[]
    return rows.map(r => ({ ...r, steps: JSON.parse(r.steps) }) as TaskPlan)
  },

  deleteByConversation(conversationId: string): void {
    getDb().prepare('DELETE FROM task_plans WHERE conversationId = ?').run(conversationId)
  }
}
