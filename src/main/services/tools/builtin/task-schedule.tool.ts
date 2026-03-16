import { exec } from 'child_process'
import { BrowserWindow, Notification } from 'electron'
import type { ToolDefinition } from '../../../../shared/types'
import { IPC_CHANNELS } from '../../../../shared/constants/ipc-channels'
import { registerTool } from '../tool-registry'
import { logger } from '../../../../shared/utils/logger'
import { DispatchRuntimeContext } from '../../ai/dispatch-context'
import { MessageRepo } from '../../../database/repositories'
import { buildScheduledTaskRecordMessage } from '../../chat/chat-record-message'
import {
  invalidateConversationRuntimeCache,
  scheduleConversationRuntimeOffload
} from '../../chat/chat-runtime.middleware'

const TAG = 'TaskScheduleTool'

interface ScheduledTask {
  id: string
  name: string
  schedule: string
  action: string
  timer: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>
  type: 'once' | 'interval'
  createdAt: number
  lastRun?: number
  runCount: number
  results: string[]
  conversationId?: string
}

const activeTasks = new Map<string, ScheduledTask>()
let taskCounter = 0

function generateTaskId(): string {
  return `task_${++taskCounter}_${Date.now()}`
}

/**
 * Push task execution result to all renderer windows + desktop notification.
 */
function pushTaskResult(task: ScheduledTask, output: string, success: boolean): void {
  const payload = {
    taskId: task.id,
    taskName: task.name,
    output: output.slice(0, 2000),
    success,
    timestamp: Date.now(),
    conversationId: task.conversationId
  }

  if (task.conversationId) {
    try {
      MessageRepo.create({
        conversationId: task.conversationId,
        role: 'assistant',
        content: buildScheduledTaskRecordMessage(payload),
        createdAt: payload.timestamp
      })
      invalidateConversationRuntimeCache(task.conversationId)
      scheduleConversationRuntimeOffload(task.conversationId)
    } catch (error) {
      logger.warn(TAG, 'Failed to persist scheduled task result to chat history', error)
    }
  }

  // Send to all browser windows
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      win.webContents.send(IPC_CHANNELS.TASK_EXECUTION_RESULT, payload)
    } catch {
      // Window might be destroyed
    }
  }

  // Desktop notification
  if (Notification.isSupported()) {
    const notification = new Notification({
      title: `GoRabbit Task: ${task.name}`,
      body: success
        ? `Task completed. ${output.slice(0, 100)}`
        : `Task failed. ${output.slice(0, 100)}`
    })
    notification.show()
  }
}

// Parse schedule string
function parseSchedule(schedule: string): { type: 'once' | 'interval'; delayMs: number } {
  // Simple delay formats: "5s", "10m", "1h", "5000" (ms)
  const delayMatch = schedule.match(/^(\d+)(ms|s|m|h)?$/)
  if (delayMatch) {
    const value = parseInt(delayMatch[1])
    const unit = delayMatch[2] || 'ms'
    const multipliers: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3600_000 }
    return { type: 'once', delayMs: value * (multipliers[unit] || 1) }
  }

  // "every Xs/Xm/Xh" format for interval
  const intervalMatch = schedule.match(/^every\s+(\d+)(ms|s|m|h)$/i)
  if (intervalMatch) {
    const value = parseInt(intervalMatch[1])
    const unit = intervalMatch[2]
    const multipliers: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3600_000 }
    return { type: 'interval', delayMs: value * (multipliers[unit] || 1) }
  }

  throw new Error(`Unsupported schedule format: "${schedule}". Use "5s", "10m", "1h", "every 30s", etc.`)
}

// ---- task_schedule ----

const taskScheduleDef: ToolDefinition = {
  name: 'task_schedule',
  description: 'Create a scheduled or delayed task. Supports one-time delays ("5s", "10m") and intervals ("every 30s"). The task will execute a shell command and notify the user with the result via desktop notification and chat.',
  category: 'system',
  parameters: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description: 'A name for the task'
      },
      schedule: {
        type: 'string',
        description: 'When to run: "5s" (5 seconds delay), "10m" (10 minutes delay), "every 30s" (repeat every 30 seconds)'
      },
      action: {
        type: 'string',
        description: 'The shell command to execute when the task fires'
      }
    },
    required: ['name', 'schedule', 'action']
  }
}

async function taskScheduleHandler(args: Record<string, unknown>): Promise<string> {
  const name = args.name as string
  const schedule = args.schedule as string
  const action = args.action as string

  if (!name) throw new Error('name is required')
  if (!schedule) throw new Error('schedule is required')
  if (!action) throw new Error('action is required')

  const { type, delayMs } = parseSchedule(schedule)
  const taskId = generateTaskId()
  const conversationId = DispatchRuntimeContext.get()?.conversationId

  // Safety limits
  if (type === 'once' && delayMs > 24 * 3600_000) {
    throw new Error('One-time delay cannot exceed 24 hours')
  }
  if (type === 'interval' && delayMs < 5000) {
    throw new Error('Interval must be at least 5 seconds')
  }

  const task: ScheduledTask = {
    id: taskId,
    name,
    schedule,
    action,
    type,
    createdAt: Date.now(),
    runCount: 0,
    results: [],
    conversationId,
    timer: null as any
  }

  // Decode subprocess output bytes, auto-detecting encoding on Windows.
  // exec() output goes through a pipe, not a console window, so chcp has
  // no effect. We try UTF-8 first, then fall back to GBK (CP936).
  const decodeOutput = (buf: Buffer): string => {
    if (!buf || buf.length === 0) return ''
    if (process.platform !== 'win32') return buf.toString('utf-8')
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf)
    } catch {
      return new TextDecoder('gbk').decode(buf)
    }
  }

  const executeAction = () => {
    task.lastRun = Date.now()
    task.runCount++
    logger.info(TAG, `Task "${name}" (${taskId}) executing: ${action}`)

    exec(action, {
      timeout: 30_000,
      maxBuffer: 50 * 1024,
      shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/bash',
      encoding: 'buffer'
    }, (error, stdoutBuf, stderrBuf) => {
      const parts: string[] = []
      const stdout = decodeOutput(stdoutBuf)
      const stderr = decodeOutput(stderrBuf)
      if (stdout) parts.push(stdout.slice(0, 2000))
      if (stderr) parts.push(`[STDERR] ${stderr.slice(0, 500)}`)

      if (error) {
        const errorOutput = parts.join('\n') || error.message
        logger.warn(TAG, `Task "${name}" error: ${error.message}`)
        task.results.push(`[FAIL] ${errorOutput}`)
        pushTaskResult(task, errorOutput, false)
      } else {
        const successOutput = parts.join('\n') || '(no output)'
        logger.info(TAG, `Task "${name}" completed.`)
        task.results.push(`[OK] ${successOutput}`)
        pushTaskResult(task, successOutput, true)
      }

      // Keep only last 20 results
      if (task.results.length > 20) {
        task.results = task.results.slice(-20)
      }
    })

    // Auto-remove one-time tasks after execution
    if (type === 'once') {
      // Small delay so the callback can still access the task
      setTimeout(() => activeTasks.delete(taskId), 35_000)
    }
  }

  if (type === 'once') {
    task.timer = setTimeout(executeAction, delayMs)
  } else {
    task.timer = setInterval(executeAction, delayMs)
  }

  activeTasks.set(taskId, task)
  logger.info(TAG, `Scheduled task "${name}" (${taskId}): ${schedule}`)

  return `Task created:\n- ID: ${taskId}\n- Name: ${name}\n- Schedule: ${schedule} (${type})\n- Action: ${action}\n- Next run: ~${delayMs}ms from now\n\nThe result will be pushed to you as a desktop notification and a chat event when the task fires.`
}

// ---- task_list ----

const taskListDef: ToolDefinition = {
  name: 'task_list',
  description: 'List all currently active scheduled tasks and their recent execution results.',
  category: 'system',
  parameters: {
    type: 'object',
    properties: {}
  }
}

async function taskListHandler(): Promise<string> {
  if (activeTasks.size === 0) {
    return 'No active scheduled tasks.'
  }

  const lines: string[] = ['Active Scheduled Tasks:', '']
  for (const task of activeTasks.values()) {
    lines.push(`- ID: ${task.id}`)
    lines.push(`  Name: ${task.name}`)
    lines.push(`  Schedule: ${task.schedule} (${task.type})`)
    lines.push(`  Action: ${task.action}`)
    lines.push(`  Run count: ${task.runCount}`)
    if (task.lastRun) {
      lines.push(`  Last run: ${new Date(task.lastRun).toLocaleString()}`)
    }
    if (task.results.length > 0) {
      lines.push(`  Latest result: ${task.results[task.results.length - 1].slice(0, 200)}`)
    }
    lines.push('')
  }

  return lines.join('\n')
}

// ---- task_cancel ----

const taskCancelDef: ToolDefinition = {
  name: 'task_cancel',
  description: 'Cancel an active scheduled task by its ID.',
  category: 'system',
  parameters: {
    type: 'object',
    properties: {
      taskId: {
        type: 'string',
        description: 'The ID of the task to cancel'
      }
    },
    required: ['taskId']
  }
}

async function taskCancelHandler(args: Record<string, unknown>): Promise<string> {
  const taskId = args.taskId as string
  if (!taskId) throw new Error('taskId is required')

  const task = activeTasks.get(taskId)
  if (!task) {
    return `Task not found: ${taskId}`
  }

  if (task.type === 'once') {
    clearTimeout(task.timer as ReturnType<typeof setTimeout>)
  } else {
    clearInterval(task.timer as ReturnType<typeof setInterval>)
  }

  activeTasks.delete(taskId)
  logger.info(TAG, `Cancelled task: ${task.name} (${taskId})`)

  return `Task cancelled: ${task.name} (${taskId})`
}

// ---- Register all task tools ----

export function registerTaskScheduleTools(): void {
  registerTool(taskScheduleDef, taskScheduleHandler)
  registerTool(taskListDef, taskListHandler)
  registerTool(taskCancelDef, taskCancelHandler)
  logger.info(TAG, 'Task schedule tools registered')
}
