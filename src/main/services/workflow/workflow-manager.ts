import { WorkflowRepo } from '../../database/repositories/workflow.repository'
import type { Workflow } from '../../../shared/types'

export class WorkflowManager {
  listWorkflows(): Workflow[] {
    return WorkflowRepo.list()
  }

  getWorkflow(id: string): Workflow | null {
    return WorkflowRepo.getById(id)
  }

  createWorkflow(data: Omit<Workflow, 'id' | 'createdAt' | 'updatedAt'>): Workflow {
    return WorkflowRepo.create(data)
  }

  updateWorkflow(workflow: Workflow): void {
    WorkflowRepo.update(workflow)
  }

  deleteWorkflow(id: string): void {
    WorkflowRepo.delete(id)
  }
}

let instance: WorkflowManager | null = null

export function getWorkflowManager(): WorkflowManager {
  if (!instance) instance = new WorkflowManager()
  return instance
}
