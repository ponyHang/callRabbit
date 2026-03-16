<script setup lang="ts">
import '@vue-flow/core/dist/style.css'
import '@vue-flow/controls/dist/style.css'
import '@vue-flow/minimap/dist/style.css'
import { computed, ref, onMounted, onUnmounted } from 'vue'
import {
  VueFlow,
  useVueFlow,
  type Node,
  type Connection,
  type NodeMouseEvent,
  type NodeTypesObject
} from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { MiniMap } from '@vue-flow/minimap'
import { Controls } from '@vue-flow/controls'
import type { Workflow, WorkflowNode, WorkflowEdge, WorkflowStepEvent } from '../../shared/types'
import { useConfirm } from '../composables/useConfirm'
import StartEndNode from '../components/workflow/nodes/StartEndNode.vue'
import AgentNode from '../components/workflow/nodes/AgentNode.vue'
import SkillNode from '../components/workflow/nodes/SkillNode.vue'
import ConditionNode from '../components/workflow/nodes/ConditionNode.vue'
import WebhookNode from '../components/workflow/nodes/WebhookNode.vue'
import NodeConfigPanel from '../components/workflow/NodeConfigPanel.vue'
import WorkflowTemplateGallery from '../components/workflow/WorkflowTemplateGallery.vue'
import type { WorkflowTemplate } from '../components/workflow/WorkflowTemplateGallery.vue'

// ---- Vue Flow setup ----
const {
  nodes: flowNodes,
  edges: flowEdges,
  addNodes,
  addEdges,
  removeNodes,
  removeEdges,
  updateNodeData,
  project,
  fitView,
  setNodes,
  setEdges
} = useVueFlow({ id: 'workflow-canvas' })

const { confirm } = useConfirm()

const nodeTypes = {
  start: StartEndNode,
  end: StartEndNode,
  agent: AgentNode,
  skill: SkillNode,
  condition: ConditionNode,
  webhook: WebhookNode
} as unknown as NodeTypesObject

// ---- State ----
const activeTab = ref<'canvas' | 'history'>('canvas')
const workflows = ref<Workflow[]>([])
const currentWorkflow = ref<Workflow | null>(null)
const workflowName = ref('')
const workflowDesc = ref('')
const workflowEnabled = ref(true)
const selectedNode = ref<WorkflowNode | null>(null)
const runningId = ref<string | null>(null)
const isSaving = ref(false)
const showTemplateGallery = ref(false)
const showGuide = ref(false)
const showDraftInspector = ref(false)
const paletteSearch = ref('')
const selectedRunId = ref<string | null>(null)

// Run history (persisted via DB; also live-updated via step events)
interface RunRecord {
  id: string
  workflowId: string
  workflowName: string
  startedAt: number
  status: 'running' | 'completed' | 'failed'
  steps: WorkflowStepEvent[]
  expandedRun: boolean
}
const runHistory = ref<RunRecord[]>([])


type WorkflowDraftData = Pick<Workflow, 'nodes' | 'edges' | 'name' | 'description' | 'isEnabled'>
type DraftChangeKind = 'added' | 'removed' | 'changed'

interface DraftChangeItem {
  id: string
  kind: DraftChangeKind
  title: string
  detail: string
}

interface WorkflowDraftDiff {
  isNew: boolean
  totalChanges: number
  meta: DraftChangeItem[]
  nodes: DraftChangeItem[]
  edges: DraftChangeItem[]
}

const DEFAULT_WORKFLOW_NAME = '新工作流'

function createDefaultWorkflowDraft(): WorkflowDraftData {
  return {
    name: DEFAULT_WORKFLOW_NAME,
    description: '',
    isEnabled: true,
    nodes: [
      {
        id: 'start',
        type: 'start',
        label: '开始',
        config: {},
        position: { x: 200, y: 80 }
      },
      {
        id: 'end',
        type: 'end',
        label: '结束',
        config: {},
        position: { x: 200, y: 320 }
      }
    ],
    edges: []
  }
}

function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(item => normalizeValue(item))
  if (value && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = normalizeValue((value as Record<string, unknown>)[key])
        return acc
      }, {})
  }
  return value
}

function stableStringify(value: unknown): string {
  return JSON.stringify(normalizeValue(value))
}

function formatTextSnippet(value: string | undefined): string {
  const text = (value || '').trim()
  if (!text) return '未填写'
  return text.length > 36 ? `${text.slice(0, 36)}…` : text
}

function formatPosition(position: { x: number; y: number }): string {
  return `(${Math.round(position.x)}, ${Math.round(position.y)})`
}

function formatNodeTitle(node: WorkflowNode): string {
  return `${node.label} · ${node.type}`
}

function formatHandleLabel(handle?: string): string {
  if (handle === 'true') return '是'
  if (handle === 'false') return '否'
  return ''
}

function formatEdgeTitle(edge: WorkflowEdge, labels: Map<string, string>): string {
  const sourceLabel = labels.get(edge.source) || edge.source
  const targetLabel = labels.get(edge.target) || edge.target
  const handle = formatHandleLabel(edge.sourceHandle)
  return handle ? `${sourceLabel} (${handle}) → ${targetLabel}` : `${sourceLabel} → ${targetLabel}`
}

function getNodeFingerprint(node: WorkflowNode): string {
  return stableStringify({
    type: node.type,
    label: node.label,
    config: node.config,
    position: {
      x: Math.round(node.position.x),
      y: Math.round(node.position.y)
    }
  })
}

function getEdgeFingerprint(edge: WorkflowEdge): string {
  return stableStringify({
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle ?? null,
    label: edge.label ?? ''
  })
}

function describeNodeChanges(previous: WorkflowNode, next: WorkflowNode): string {
  const changes: string[] = []
  if (previous.label !== next.label) changes.push(`名称 ${previous.label} → ${next.label}`)
  if (previous.type !== next.type) changes.push(`类型 ${previous.type} → ${next.type}`)
  if (
    Math.round(previous.position.x) !== Math.round(next.position.x)
    || Math.round(previous.position.y) !== Math.round(next.position.y)
  ) {
    changes.push(`位置 ${formatPosition(previous.position)} → ${formatPosition(next.position)}`)
  }
  if (stableStringify(previous.config) !== stableStringify(next.config)) changes.push('配置已更新')
  return changes.join(' · ') || '节点内容已更新'
}

function describeEdgeChanges(previous: WorkflowEdge, next: WorkflowEdge, labels: Map<string, string>): string {
  const changes: string[] = []
  if (previous.source !== next.source || previous.target !== next.target) {
    changes.push(`节点关系 ${formatEdgeTitle(previous, labels)} → ${formatEdgeTitle(next, labels)}`)
  }
  if ((previous.sourceHandle ?? '') !== (next.sourceHandle ?? '')) {
    changes.push(`分支 ${formatHandleLabel(previous.sourceHandle) || '默认'} → ${formatHandleLabel(next.sourceHandle) || '默认'}`)
  }
  if ((previous.label ?? '') !== (next.label ?? '')) changes.push('连线标签已更新')
  return changes.join(' · ') || '连线已更新'
}

function buildWorkflowDraftDiff(draft: WorkflowDraftData, saved: Workflow | null): WorkflowDraftDiff {
  const baseline: WorkflowDraftData = saved
    ? {
        name: saved.name,
        description: saved.description,
        isEnabled: saved.isEnabled,
        nodes: saved.nodes,
        edges: saved.edges
      }
    : createDefaultWorkflowDraft()

  const meta: DraftChangeItem[] = []
  const nodes: DraftChangeItem[] = []
  const edges: DraftChangeItem[] = []

  if (baseline.name !== draft.name) {
    meta.push({
      id: 'meta-name',
      kind: saved ? 'changed' : 'added',
      title: '名称',
      detail: saved
        ? `已从「${formatTextSnippet(baseline.name)}」调整为「${formatTextSnippet(draft.name)}」`
        : `待保存为「${formatTextSnippet(draft.name)}」`
    })
  }

  if ((baseline.description || '').trim() !== (draft.description || '').trim()) {
    meta.push({
      id: 'meta-description',
      kind: saved ? 'changed' : 'added',
      title: '描述',
      detail: saved
        ? `已从「${formatTextSnippet(baseline.description)}」调整为「${formatTextSnippet(draft.description)}」`
        : `已填写描述：${formatTextSnippet(draft.description)}`
    })
  }

  if (baseline.isEnabled !== draft.isEnabled) {
    meta.push({
      id: 'meta-enabled',
      kind: 'changed',
      title: '启用状态',
      detail: draft.isEnabled ? '草案会在保存后启用' : '草案会在保存后停用'
    })
  }

  const baselineNodeMap = new Map(baseline.nodes.map(node => [node.id, node]))
  const draftNodeMap = new Map(draft.nodes.map(node => [node.id, node]))
  const edgeLabelMap = new Map<string, string>()
  for (const node of [...baseline.nodes, ...draft.nodes]) {
    edgeLabelMap.set(node.id, node.label)
  }

  for (const node of draft.nodes) {
    const previous = baselineNodeMap.get(node.id)
    if (!previous) {
      nodes.push({
        id: `node-added-${node.id}`,
        kind: 'added',
        title: formatNodeTitle(node),
        detail: `新增节点，位置 ${formatPosition(node.position)}`
      })
      continue
    }
    if (getNodeFingerprint(previous) !== getNodeFingerprint(node)) {
      nodes.push({
        id: `node-changed-${node.id}`,
        kind: 'changed',
        title: formatNodeTitle(node),
        detail: describeNodeChanges(previous, node)
      })
    }
  }

  for (const node of baseline.nodes) {
    if (!draftNodeMap.has(node.id)) {
      nodes.push({
        id: `node-removed-${node.id}`,
        kind: 'removed',
        title: formatNodeTitle(node),
        detail: '该节点已从当前草案中移除'
      })
    }
  }

  const baselineEdgeMap = new Map(baseline.edges.map(edge => [edge.id, edge]))
  const draftEdgeMap = new Map(draft.edges.map(edge => [edge.id, edge]))

  for (const edge of draft.edges) {
    const previous = baselineEdgeMap.get(edge.id)
    if (!previous) {
      edges.push({
        id: `edge-added-${edge.id}`,
        kind: 'added',
        title: formatEdgeTitle(edge, edgeLabelMap),
        detail: '新增连线'
      })
      continue
    }
    if (getEdgeFingerprint(previous) !== getEdgeFingerprint(edge)) {
      edges.push({
        id: `edge-changed-${edge.id}`,
        kind: 'changed',
        title: formatEdgeTitle(edge, edgeLabelMap),
        detail: describeEdgeChanges(previous, edge, edgeLabelMap)
      })
    }
  }

  for (const edge of baseline.edges) {
    if (!draftEdgeMap.has(edge.id)) {
      edges.push({
        id: `edge-removed-${edge.id}`,
        kind: 'removed',
        title: formatEdgeTitle(edge, edgeLabelMap),
        detail: '该连线已从当前草案中移除'
      })
    }
  }

  return {
    isNew: !saved,
    totalChanges: meta.length + nodes.length + edges.length,
    meta,
    nodes,
    edges
  }
}

async function loadRunHistory() {
  try {
    const rows = await window.api.workflowRunList()
    runHistory.value = rows.map((r: any) => ({ ...r, expandedRun: false }))
    selectedRunId.value = runHistory.value.find(run => run.id === selectedRunId.value)?.id ?? runHistory.value[0]?.id ?? null
  } catch { /* ignore */ }
}

async function clearRunHistory() {
  await window.api.workflowRunClear()
  runHistory.value = []
  selectedRunId.value = null
}

// Dragging node type from palette
const dragNodeType = ref<string | null>(null)

// Node palette definitions
const paletteGroupMeta = {
  trigger: { label: '触发与入口', order: 0 },
  execute: { label: '执行节点', order: 1 },
  logic: { label: '逻辑与分支', order: 2 },
  output: { label: '结果与收尾', order: 3 }
} as const

const nodePaletteItems = [
  { type: 'start', label: '开始', color: '#22c55e', tooltip: '工作流起点，每个流程只需一个', group: 'trigger' },
  { type: 'webhook', label: 'Webhook', color: '#0ea5e9', tooltip: '接收外部 HTTP 事件，需通过集成模块触发', group: 'trigger' },
  { type: 'agent', label: 'Agent', color: '#3b82f6', tooltip: '像 Dify 的 LLM 节点一样承担主要推理和生成任务', group: 'execute' },
  { type: 'skill', label: '技能', color: '#8b5cf6', tooltip: '调用已安装的技能模块执行特定功能', group: 'execute' },
  { type: 'condition', label: '条件', color: '#eab308', tooltip: '根据上一节点输出进行分支判断（是/否）', group: 'logic' },
  { type: 'end', label: '结束', color: '#ef4444', tooltip: '工作流终点，标记流程结束', group: 'output' }
] as const

const paletteGroups = computed(() => {
  const keyword = paletteSearch.value.trim().toLowerCase()
  return Object.entries(paletteGroupMeta)
    .sort((left, right) => left[1].order - right[1].order)
    .map(([key, meta]) => ({
      key,
      label: meta.label,
      items: nodePaletteItems.filter(item => {
        if (item.group !== key) return false
        if (!keyword) return true
        const haystack = `${item.label} ${item.tooltip} ${item.type}`.toLowerCase()
        return haystack.includes(keyword)
      })
    }))
    .filter(group => group.items.length > 0)
})

// ---- Load workflows ----
let offStepEvent: (() => void) | null = null

onMounted(async () => {
  await loadWorkflows()
  await loadRunHistory()
  // Subscribe to step events for live run tracking
  offStepEvent = window.api.onWorkflowStepEvent((event: WorkflowStepEvent) => {
    handleStepEvent(event)
  })
})

onUnmounted(() => {
  offStepEvent?.()
  offStepEvent = null
})

async function loadWorkflows() {
  try {
    workflows.value = await window.api.workflowList()
    if (currentWorkflow.value) {
      const refreshed = workflows.value.find(item => item.id === currentWorkflow.value?.id)
      if (refreshed) currentWorkflow.value = refreshed
    }
  } catch (e) {
    console.error('Failed to load workflows:', e)
  }
}

function applyTemplate(tpl: WorkflowTemplate) {
  showTemplateGallery.value = false
  currentWorkflow.value = null
  workflowName.value = tpl.name
  workflowDesc.value = tpl.description
  workflowEnabled.value = true
  selectedNode.value = null
  setNodes(tpl.nodes.map(n => ({
    id: n.id,
    type: n.type,
    position: n.position,
    data: { label: n.label, nodeType: n.type, config: { ...n.config } }
  })))
  setEdges(tpl.edges.map(e => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined
  })))
  setTimeout(() => fitView({ padding: 0.3 }), 100)
}

// ---- Workflow List Actions ----
function selectWorkflow(wf: Workflow) {
  currentWorkflow.value = wf
  showDraftInspector.value = false
  workflowName.value = wf.name
  workflowDesc.value = wf.description
  workflowEnabled.value = wf.isEnabled
  selectedNode.value = null
  loadFlowFromWorkflow(wf)
}

function createNew() {
  const draft = createDefaultWorkflowDraft()
  currentWorkflow.value = null
  showDraftInspector.value = false
  workflowName.value = draft.name
  workflowDesc.value = draft.description
  workflowEnabled.value = draft.isEnabled
  selectedNode.value = null
  setNodes(draft.nodes.map(node => ({
    id: node.id,
    type: node.type,
    position: node.position,
    data: { label: node.label, nodeType: node.type, config: { ...node.config } }
  })))
  setEdges([])
  setTimeout(() => fitView({ padding: 0.3 }), 100)
}

function loadFlowFromWorkflow(wf: Workflow) {
  setNodes(wf.nodes.map(n => ({
    id: n.id,
    type: n.type,
    position: n.position,
    data: {
      label: n.label,
      nodeType: n.type,
      config: { ...n.config }
    }
  })))
  setEdges(wf.edges.map(e => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    label: e.label
  })))
  setTimeout(() => fitView({ padding: 0.3 }), 100)
}

// Convert VueFlow state back to Workflow format
function buildWorkflowData(): WorkflowDraftData {
  const nodes: WorkflowNode[] = flowNodes.value.map(n => ({
    id: n.id,
    type: n.type as WorkflowNode['type'],
    label: n.data.label,
    config: { ...n.data.config },
    position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }
  }))
  const edges: WorkflowEdge[] = flowEdges.value.map(e => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined,
    label: typeof e.label === 'string' ? e.label : undefined
  }))
  return { nodes, edges, name: workflowName.value, description: workflowDesc.value, isEnabled: workflowEnabled.value }
}

const workflowDraft = computed<WorkflowDraftData>(() => buildWorkflowData())
const workflowDraftDiff = computed<WorkflowDraftDiff>(() => buildWorkflowDraftDiff(workflowDraft.value, currentWorkflow.value))
const hasUnsavedChanges = computed(() => workflowDraftDiff.value.totalChanges > 0)
const sidePanelMode = computed<'node' | 'draft' | null>(() => {
  if (showDraftInspector.value) return 'draft'
  if (selectedNode.value) return 'node'
  return hasUnsavedChanges.value ? 'draft' : null
})
const draftBlueprint = computed(() => {
  const orderedNodes = [...workflowDraft.value.nodes].sort((left, right) => {
    if (left.position.y !== right.position.y) return left.position.y - right.position.y
    return left.position.x - right.position.x
  })
  return orderedNodes.map(node => node.label).join(' → ')
})
const workflowNodeCount = computed(() => workflowDraft.value.nodes.length)
const workflowEdgeCount = computed(() => workflowDraft.value.edges.length)
const workflowHeaderCaption = computed(() => currentWorkflow.value
  ? `上次保存：${formatDateTime(currentWorkflow.value.updatedAt)}`
  : '当前是未保存草案，建议先保存后再运行。'
)
const selectedRun = computed<RunRecord | null>(() => runHistory.value.find(run => run.id === selectedRunId.value) ?? runHistory.value[0] ?? null)

function diffMarker(kind: DraftChangeKind): string {
  switch (kind) {
    case 'added': return '+'
    case 'removed': return '-'
    default: return '~'
  }
}

async function saveWorkflow() {
  if (!workflowName.value.trim()) return
  isSaving.value = true
  try {
    const data = buildWorkflowData()
    let savedId = currentWorkflow.value?.id ?? null

    if (currentWorkflow.value) {
      const updatedWorkflow = { ...currentWorkflow.value, ...data, updatedAt: Date.now() }
      await window.api.workflowUpdate(updatedWorkflow)
      currentWorkflow.value = updatedWorkflow
    } else {
      const created = await window.api.workflowCreate(data)
      currentWorkflow.value = created
      savedId = created.id
    }

    await loadWorkflows()
    if (savedId || currentWorkflow.value?.id) {
      const targetId = savedId || currentWorkflow.value?.id
      const refreshed = workflows.value.find(item => item.id === targetId)
      if (refreshed) {
        currentWorkflow.value = refreshed
        workflowName.value = refreshed.name
        workflowDesc.value = refreshed.description
        workflowEnabled.value = refreshed.isEnabled
      }
    }
    showDraftInspector.value = false
  } catch (e) {
    console.error('Save failed:', e)
  } finally {
    isSaving.value = false
  }
}


async function discardDraftChanges() {
  if (!showDraftInspector.value && !hasUnsavedChanges.value) return

  if (hasUnsavedChanges.value) {
    const confirmed = await confirm({
      title: '丢弃工作流草案',
      message: currentWorkflow.value
        ? '回退后将恢复到已保存版本，未保存的节点、连线和配置会丢失。确定继续吗？'
        : '回退后将清空当前草案，未保存的节点、连线和配置会丢失。确定继续吗？',
      confirmText: '丢弃草案',
      cancelText: '继续编辑',
      type: 'warning'
    })
    if (!confirmed) return
  }

  showDraftInspector.value = false
  if (currentWorkflow.value) {
    selectWorkflow(currentWorkflow.value)
    return
  }
  createNew()
}

async function deleteWorkflow() {
  if (!currentWorkflow.value) return
  if (!await confirm({ title: '删除工作流', message: `确定删除工作流「${currentWorkflow.value.name}」？此操作不可恢复。`, type: 'danger' })) return
  await window.api.workflowDelete(currentWorkflow.value.id)
  currentWorkflow.value = null
  showDraftInspector.value = false
  workflowName.value = ''
  setNodes([])
  setEdges([])
  await loadWorkflows()
}

async function runWorkflow() {
  if (!currentWorkflow.value) return

  if (hasUnsavedChanges.value) {
    const confirmed = await confirm({
      title: '存在未保存的工作流草案',
      message: '当前画布有未保存变更。建议先保存，再运行最新版本的工作流。',
      confirmText: '先保存并运行',
      cancelText: '取消',
      type: 'warning'
    })
    if (!confirmed) return
    await saveWorkflow()
    if (!currentWorkflow.value || hasUnsavedChanges.value) return
  }

  runningId.value = currentWorkflow.value.id
  activeTab.value = 'history'
  try {
    await window.api.workflowTrigger(currentWorkflow.value.id)
    await loadRunHistory()
  } finally {
    setTimeout(() => { runningId.value = null }, 2000)
  }
}

// ---- Canvas Events ----
function onConnect(connection: Connection) {
  const edgeId = `e-${connection.source}-${connection.target}-${Date.now()}`
  const label = connection.sourceHandle === 'true' ? '是' : connection.sourceHandle === 'false' ? '否' : undefined
  addEdges([{
    id: edgeId,
    source: connection.source!,
    target: connection.target!,
    sourceHandle: connection.sourceHandle ?? undefined,
    label
  }])
}

function onNodeClick({ node }: NodeMouseEvent) {
  showDraftInspector.value = false
  // Map VueFlow node data back to WorkflowNode
  selectedNode.value = {
    id: node.id,
    type: node.type as WorkflowNode['type'],
    label: node.data.label,
    config: { ...node.data.config },
    position: { x: Math.round(node.position.x), y: Math.round(node.position.y) }
  }
}

function onPaneClick() {
  selectedNode.value = null
}

function onUpdateNode(updated: WorkflowNode) {
  updateNodeData(updated.id, { label: updated.label, nodeType: updated.type, config: { ...updated.config } })
  selectedNode.value = updated
}

// Context menu for node deletion
const contextMenu = ref<{ x: number; y: number; nodeId: string } | null>(null)

function onNodeContextMenu({ event, node }: NodeMouseEvent) {
  event.preventDefault()
  const point = 'touches' in event ? event.touches[0] ?? event.changedTouches[0] : event
  if (!point) return
  contextMenu.value = { x: point.clientX, y: point.clientY, nodeId: node.id }
}

function deleteContextNode() {
  if (!contextMenu.value) return
  const { nodeId } = contextMenu.value
  if (nodeId === 'start' || nodeId === 'end') {
    contextMenu.value = null
    return
  }
  removeNodes([nodeId])
  const edgesToRemove = flowEdges.value.filter(e => e.source === nodeId || e.target === nodeId)
  if (edgesToRemove.length > 0) removeEdges(edgesToRemove.map(e => e.id))
  if (selectedNode.value?.id === nodeId) selectedNode.value = null
  contextMenu.value = null
}

// ---- Drag from palette ----
function onDragStart(event: DragEvent, type: string) {
  dragNodeType.value = type
  event.dataTransfer!.effectAllowed = 'move'
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  if (!dragNodeType.value) return

  const canvasEl = (event.currentTarget as HTMLElement).querySelector('.vue-flow__renderer') as HTMLElement
  const rect = canvasEl?.getBoundingClientRect() ?? (event.currentTarget as HTMLElement).getBoundingClientRect()
  const rawPos = project({ x: event.clientX - rect.left, y: event.clientY - rect.top })

  const type = dragNodeType.value
  const id = `${type}-${Date.now()}`
  const labelMap: Record<string, string> = {
    start: '开始', agent: 'Agent 节点', skill: '技能节点', condition: '条件', webhook: 'Webhook 节点', end: '结束'
  }

  const newNode: Node = {
    id,
    type,
    position: rawPos,
    data: { label: labelMap[type] ?? type, nodeType: type, config: {} }
  }

  addNodes([newNode])
  dragNodeType.value = null
}

// ---- Run history ----
function handleStepEvent(event: WorkflowStepEvent) {
  let run = runHistory.value.find(r => r.workflowId === event.workflowId && r.status === 'running')
  if (!run) {
    const wf = workflows.value.find(w => w.id === event.workflowId)
    run = {
      id: `run-${Date.now()}`,
      workflowId: event.workflowId,
      workflowName: wf?.name ?? event.workflowId,
      startedAt: Date.now(),
      status: 'running',
      steps: [],
      expandedRun: false
    }
    runHistory.value.unshift(run)
    if (runHistory.value.length > 50) runHistory.value.pop()
  }

  const existing = run.steps.find(s => s.nodeId === event.nodeId)
  if (existing) {
    Object.assign(existing, event)
  } else {
    run.steps.push({ ...event })
  }

  if (event.status === 'failed') {
    run.status = 'failed'
  } else if (event.nodeId === run.steps[run.steps.length - 1]?.nodeId && event.status === 'completed') {
    const wf = workflows.value.find(w => w.id === event.workflowId)
    const node = wf?.nodes.find(n => n.id === event.nodeId)
    if (node?.type === 'end') run.status = 'completed'
  }

  selectedRunId.value = run.id
}

function stepIcon(status: string): string {
  switch (status) {
    case 'completed': return '✓'
    case 'failed': return '✕'
    case 'running': return '▶'
    case 'skipped': return '⊘'
    default: return '○'
  }
}


function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', { hour12: false })
}

function selectRun(runId: string) {
  selectedRunId.value = runId
}

function runStatusLabel(status: RunRecord['status']): string {
  return status === 'running' ? '执行中' : status === 'completed' ? '成功' : '失败'
}

function countRunSteps(run: RunRecord, status: WorkflowStepEvent['status']): number {
  return run.steps.filter(step => step.status === status).length
}

function stepPreview(step: WorkflowStepEvent): string {
  return step.error || step.output || '该步骤暂无输出'
}
</script>

<template>
  <div class="workflow-page" @click="contextMenu = null">
    <!-- Tab bar -->
    <div class="tab-bar">
      <button :class="['tab', activeTab === 'canvas' ? 'active' : '']" @click="activeTab = 'canvas'">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="9" y="15" width="6" height="6" rx="1"/><path d="M6 9v3a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V9"/></svg>
        编排设计
      </button>
      <button :class="['tab', activeTab === 'history' ? 'active' : '']" @click="activeTab = 'history'">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        调试记录
        <span v-if="runHistory.length" class="history-badge">{{ runHistory.length }}</span>
      </button>
    </div>

    <!-- ===== CANVAS TAB ===== -->
    <div v-show="activeTab === 'canvas'" class="canvas-tab">
      <!-- Toolbar -->
      <div class="toolbar">
        <div class="toolbar-main">
          <input v-model="workflowName" class="name-input" placeholder="工作流名称..." />
          <label class="enabled-toggle" :class="{ 'is-enabled': workflowEnabled }">
            <input type="checkbox" v-model="workflowEnabled" />
            <span class="enabled-toggle__track">
              <span class="enabled-toggle__thumb" />
            </span>
            <span class="enabled-toggle__text">{{ workflowEnabled ? '已启用' : '已停用' }}</span>
          </label>
          <div v-if="hasUnsavedChanges" class="draft-summary">
            <span class="draft-pill">{{ workflowDraftDiff.totalChanges }} 项未保存变更</span>
          </div>
        </div>
        <div class="toolbar-actions">
          <button class="tb-btn" @click="showTemplateGallery = true" title="模板库">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>
            模板库
          </button>
          <button class="tb-btn" @click="createNew" title="新建工作流">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            新建
          </button>
          <button
            class="tb-btn"
            :class="{ active: sidePanelMode === 'draft' }"
            @click="showDraftInspector = !showDraftInspector"
            :disabled="!hasUnsavedChanges && sidePanelMode !== 'draft'"
            title="查看草案差异"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9"/><path d="M4 12h16"/><path d="M4 17h9"/><path d="M17 5l3 3-3 3"/><path d="M17 14l3 3-3 3"/></svg>
            草案
            <span v-if="hasUnsavedChanges" class="tb-badge">{{ workflowDraftDiff.totalChanges }}</span>
          </button>
          <button class="tb-btn primary" @click="saveWorkflow" :disabled="isSaving || !workflowName.trim()">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
            {{ isSaving ? '保存中...' : '保存' }}
          </button>
          <button class="tb-btn success" @click="runWorkflow" :disabled="!currentWorkflow || runningId === currentWorkflow?.id">
            <span v-if="runningId === currentWorkflow?.id" class="spin-dot" />
            <svg v-else width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            {{ runningId === currentWorkflow?.id ? '运行中...' : '运行' }}
          </button>
          <button v-if="currentWorkflow" class="tb-btn danger" @click="deleteWorkflow" title="删除工作流">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
            删除
          </button>
        </div>
      </div>

      <div class="toolbar-meta">
        <input
          v-model="workflowDesc"
          class="desc-input"
          placeholder="用一句话描述这个工作流要完成的任务、输入来源和预期输出…"
        />
        <div class="meta-pills">
          <span class="meta-pill strong">{{ currentWorkflow ? '已保存工作流' : '新建草案' }}</span>
          <span class="meta-pill">{{ workflowNodeCount }} 节点</span>
          <span class="meta-pill">{{ workflowEdgeCount }} 连线</span>
          <span class="meta-pill">{{ workflowHeaderCaption }}</span>
        </div>
      </div>

      <div class="main-area">
        <!-- Left panel: palette + workflow list -->
        <div class="left-panel">
          <div class="guide-section guide-section--hero">
            <button class="guide-toggle guide-toggle--hero" @click="showGuide = !showGuide">
              <span class="guide-toggle-copy">
                <span class="guide-toggle-title">Dify 风格工作台</span>
                <span class="guide-toggle-subtitle">左侧选节点，中间编排，右侧改配置，切到调试记录看结果。</span>
              </span>
              <svg :style="{ transform: showGuide ? 'rotate(90deg)' : '' }" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
            <div v-if="showGuide" class="guide-body">
              <ol class="guide-steps">
                <li>从左侧拖拽<strong>触发 / 执行 / 逻辑</strong>节点到画布</li>
                <li>连接节点后，在右侧完成节点配置或审查草案差异</li>
                <li>保存后运行，并在<strong>调试记录</strong>查看步骤明细</li>
              </ol>
              <p class="guide-tip">💡 用 <code v-pre>{{output}}</code> 引用上一节点输出，体验更接近 Dify 的变量流转方式。</p>
            </div>
          </div>

          <div class="section-divider" />

          <div class="palette-section">
            <div class="panel-section-title">节点库</div>
            <input v-model="paletteSearch" class="palette-search" placeholder="搜索节点、触发器或能力" />
            <div v-for="group in paletteGroups" :key="group.key" class="palette-group">
              <div class="palette-group-title">
                <span>{{ group.label }}</span>
                <span>{{ group.items.length }}</span>
              </div>
              <div
                v-for="item in group.items"
                :key="item.type"
                class="palette-card palette-card--dify"
                draggable="true"
                :title="item.tooltip"
                @dragstart="onDragStart($event, item.type)"
              >
                <span class="palette-dot" :style="{ background: item.color }" />
                <div class="palette-card-body">
                  <span class="palette-label">{{ item.label }}</span>
                  <span class="palette-desc">{{ item.tooltip }}</span>
                </div>
              </div>
            </div>
            <div v-if="paletteGroups.length === 0" class="palette-empty">没有匹配的节点，试试搜索 Agent 或 Webhook。</div>
          </div>

          <div class="section-divider" />

          <div class="workflow-list-section">
            <div class="panel-section-title">工作流列表</div>
            <div class="workflow-list-summary">
              <span class="summary-pill">{{ workflowNodeCount }} 节点</span>
              <span class="summary-pill">{{ workflowEdgeCount }} 连线</span>
              <span class="summary-pill">{{ workflows.length }} 已保存</span>
            </div>
            <div
              v-for="wf in workflows"
              :key="wf.id"
              class="wf-list-item"
              :class="{ active: currentWorkflow?.id === wf.id }"
              @click="selectWorkflow(wf)"
            >
              <span class="wf-enabled-dot" :class="wf.isEnabled ? 'on' : 'off'" />
              <span class="wf-name">{{ wf.name }}</span>
            </div>
            <div v-if="workflows.length === 0" class="wf-empty">暂无工作流</div>
          </div>
        </div>

        <!-- Canvas area -->
        <div
          class="canvas-area"
          @drop="onDrop"
          @dragover.prevent
        >
          <VueFlow
            :node-types="nodeTypes"
            fit-view-on-init
            class="vue-flow-canvas"
            @connect="onConnect"
            @node-click="onNodeClick"
            @pane-click="onPaneClick"
            @node-context-menu="onNodeContextMenu"
          >
            <Background pattern-color="var(--color-border)" :gap="20" :size="1" />
            <MiniMap />
            <Controls />
            <!-- Empty state overlay -->
            <template v-if="flowNodes.length === 0">
              <div class="canvas-empty">
                <div class="empty-icon">
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="9" y="15" width="6" height="6" rx="1"/><path d="M6 9v3a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V9"/></svg>
                </div>
                <p>从左侧拖拽节点，或选择已有工作流</p>
                <div class="empty-actions">
                  <button class="btn-empty-action" @click="createNew">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    新建空白
                  </button>
                  <button class="btn-empty-action primary" @click="showTemplateGallery = true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>
                    从模板开始
                  </button>
                </div>
              </div>
            </template>
          </VueFlow>

          <!-- Context menu -->
          <div
            v-if="contextMenu"
            class="context-menu"
            :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
            @click.stop
          >
            <button class="ctx-item danger" @click="deleteContextNode">删除节点</button>
          </div>
        </div>

        <!-- Right panel -->
        <NodeConfigPanel
          v-if="sidePanelMode === 'node' && selectedNode"
          :node="selectedNode"
          @update:node="onUpdateNode"
        />
        <div v-else-if="sidePanelMode === 'draft'" class="draft-panel">
          <div class="draft-panel-header">
            <div>
              <div class="draft-panel-title">工作流草案</div>
              <div class="draft-panel-subtitle">
                {{ currentWorkflow ? '与已保存版本对比' : '未保存的新工作流草案' }}
              </div>
            </div>
            <span class="draft-total-badge">{{ workflowDraftDiff.totalChanges }}</span>
          </div>

          <div class="draft-panel-actions">
            <button class="draft-action" @click="showDraftInspector = false">
              {{ selectedNode ? '返回节点配置' : '收起面板' }}
            </button>
            <button v-if="hasUnsavedChanges" class="draft-action danger" @click="discardDraftChanges">
              回退草案
            </button>
          </div>

          <div class="draft-section">
            <div class="draft-section-label">执行草图</div>
            <div class="draft-blueprint">{{ draftBlueprint || '暂无节点' }}</div>
          </div>

          <div class="draft-section">
            <div class="draft-section-label">变更概览</div>
            <div class="draft-stats">
              <span class="draft-stat"><strong>{{ workflowDraftDiff.meta.length }}</strong> 元信息</span>
              <span class="draft-stat"><strong>{{ workflowDraftDiff.nodes.length }}</strong> 节点</span>
              <span class="draft-stat"><strong>{{ workflowDraftDiff.edges.length }}</strong> 连线</span>
            </div>
          </div>

          <div v-if="workflowDraftDiff.totalChanges === 0" class="draft-empty">
            当前草案与基线一致，可以直接运行已保存版本。
          </div>

          <div v-if="workflowDraftDiff.meta.length" class="draft-change-group">
            <div class="draft-group-title">基本信息</div>
            <div
              v-for="item in workflowDraftDiff.meta"
              :key="item.id"
              class="draft-change-item"
              :class="item.kind"
            >
              <span class="draft-marker">{{ diffMarker(item.kind) }}</span>
              <div class="draft-change-body">
                <div class="draft-change-title">{{ item.title }}</div>
                <div class="draft-change-detail">{{ item.detail }}</div>
              </div>
            </div>
          </div>

          <div v-if="workflowDraftDiff.nodes.length" class="draft-change-group">
            <div class="draft-group-title">节点变化</div>
            <div
              v-for="item in workflowDraftDiff.nodes"
              :key="item.id"
              class="draft-change-item"
              :class="item.kind"
            >
              <span class="draft-marker">{{ diffMarker(item.kind) }}</span>
              <div class="draft-change-body">
                <div class="draft-change-title">{{ item.title }}</div>
                <div class="draft-change-detail">{{ item.detail }}</div>
              </div>
            </div>
          </div>

          <div v-if="workflowDraftDiff.edges.length" class="draft-change-group">
            <div class="draft-group-title">连线变化</div>
            <div
              v-for="item in workflowDraftDiff.edges"
              :key="item.id"
              class="draft-change-item"
              :class="item.kind"
            >
              <span class="draft-marker">{{ diffMarker(item.kind) }}</span>
              <div class="draft-change-body">
                <div class="draft-change-title">{{ item.title }}</div>
                <div class="draft-change-detail">{{ item.detail }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ===== HISTORY TAB ===== -->
    <div v-show="activeTab === 'history'" class="history-tab history-tab--dify">
      <div class="history-header history-header--dify">
        <div>
          <h3 class="history-title">调试记录</h3>
          <p class="history-subtitle">参考 Dify 的运行详情布局：左侧挑选运行，右侧直观看步骤结果与错误。</p>
        </div>
        <div class="history-header-actions">
          <span class="history-count">{{ runHistory.length }} 条</span>
          <button v-if="runHistory.length" class="btn-clear-history" @click="clearRunHistory">清空</button>
        </div>
      </div>

      <div v-if="runHistory.length === 0" class="history-empty history-empty--dify">
        <p>还没有调试记录</p>
        <p style="font-size:11px;margin-top:4px;">运行工作流后，这里会展示每次执行的结果、步骤和错误细节。</p>
      </div>

      <div v-else class="history-layout">
        <div class="history-run-list">
          <button
            v-for="run in runHistory"
            :key="run.id"
            class="run-card run-card--list"
            :class="{ active: selectedRun?.id === run.id }"
            @click="selectRun(run.id)"
          >
            <span :class="['run-status-dot', run.status]" />
            <div class="run-card-copy">
              <span class="run-name">{{ run.workflowName }}</span>
              <span class="run-time">{{ formatDateTime(run.startedAt) }}</span>
            </div>
            <span :class="['run-status-text', run.status]">{{ runStatusLabel(run.status) }}</span>
          </button>
        </div>

        <div class="history-detail">
          <template v-if="selectedRun">
            <div class="history-detail-summary">
              <div class="history-summary-card">
                <span class="history-summary-label">状态</span>
                <strong class="history-summary-value">{{ runStatusLabel(selectedRun.status) }}</strong>
              </div>
              <div class="history-summary-card">
                <span class="history-summary-label">完成步骤</span>
                <strong class="history-summary-value">{{ countRunSteps(selectedRun, 'completed') }}</strong>
              </div>
              <div class="history-summary-card">
                <span class="history-summary-label">失败步骤</span>
                <strong class="history-summary-value">{{ countRunSteps(selectedRun, 'failed') }}</strong>
              </div>
              <div class="history-summary-card">
                <span class="history-summary-label">总步骤</span>
                <strong class="history-summary-value">{{ selectedRun.steps.length }}</strong>
              </div>
            </div>

            <div class="history-detail-title">步骤轨迹</div>
            <div class="run-steps-list run-steps-list--dify">
              <div v-for="step in selectedRun.steps" :key="`${selectedRun.id}-${step.nodeId}`" class="step-row step-row--dify" :class="step.status">
                <div class="step-main">
                  <span class="step-icon">{{ stepIcon(step.status) }}</span>
                  <div class="step-copy">
                    <span class="step-label">{{ step.nodeLabel }}</span>
                    <span class="step-status-badge">{{ step.status }}</span>
                  </div>
                </div>
                <pre class="step-detail">{{ stepPreview(step) }}</pre>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
    <!-- Template Gallery Modal -->
    <WorkflowTemplateGallery
      v-if="showTemplateGallery"
      @use="applyTemplate"
      @close="showTemplateGallery = false"
    />
  </div>
</template>

<style scoped>
.workflow-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--color-bg);
}

/* ---- Tab bar ---- */
.tab-bar {
  display: flex;
  gap: 2px;
  padding: 8px 16px 0;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg);
  flex-shrink: 0;
}

.tab {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 8px 8px 0 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-secondary);
  background: transparent;
  border: none;
  cursor: pointer;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
}

.tab:hover { color: var(--color-text); background: var(--color-bg-secondary); }
.tab.active { color: var(--color-primary); border-bottom-color: var(--color-primary); background: var(--color-bg); }

.history-badge {
  background: var(--color-primary);
  color: #fff;
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 8px;
  font-weight: 700;
}

/* ---- Canvas Tab ---- */
.canvas-tab {
  display: flex;
  flex-direction: column;
  flex: 1;
  overflow: hidden;
}

/* ---- Toolbar ---- */
.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg);
  flex-shrink: 0;
}

.name-input {
  flex: 1;
  max-width: 240px;
  padding: 6px 10px;
  border-radius: 7px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text);
  font-size: 13px;
  font-weight: 500;
}

.enabled-toggle {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--color-text-secondary);
  cursor: pointer;
  user-select: none;
}

.draft-summary { display: flex; align-items: center; gap: 6px; }

.draft-pill {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(99,102,241,0.08);
  color: var(--color-primary);
  font-size: 11px;
  font-weight: 600;
}

.toolbar-actions { display: flex; gap: 6px; margin-left: auto; }

.tb-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 500;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text);
  cursor: pointer;
}

.tb-btn:hover { background: var(--color-bg-tertiary); }
.tb-btn.active {
  color: var(--color-primary);
  border-color: rgba(99,102,241,0.28);
  background: var(--color-primary-light, #eff6ff);
}
.tb-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.tb-btn.primary { background: var(--color-primary); color: #fff; border-color: transparent; }
.tb-btn.primary:hover { background: var(--color-primary-hover); }
.tb-btn.success { background: #22c55e; color: #fff; border-color: transparent; }
.tb-btn.success:hover:not(:disabled) { background: #16a34a; }
.tb-btn.danger { color: #dc2626; }
.tb-btn.danger:hover { background: rgba(239,68,68,0.1); border-color: rgba(239,68,68,0.3); }

.tb-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(99,102,241,0.14);
  color: inherit;
  font-size: 10px;
  font-weight: 700;
}

.spin-dot {
  width: 10px; height: 10px;
  border: 2px solid rgba(255,255,255,0.4);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

/* ---- Main 3-column area ---- */
.main-area {
  display: flex;
  flex: 1;
  overflow: hidden;
}

/* ---- Left panel ---- */
.left-panel {
  width: 180px;
  flex-shrink: 0;
  border-right: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  background: var(--color-bg);
  padding: 10px 0;
}

.panel-section-title {
  font-size: 10px;
  font-weight: 700;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  padding: 0 12px;
  margin-bottom: 6px;
}

.palette-section { padding: 4px 8px; }

.palette-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  margin-bottom: 4px;
  border-radius: 7px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text);
  cursor: grab;
  user-select: none;
}

.palette-card:active { cursor: grabbing; }
.palette-card:hover { background: var(--color-bg-tertiary); }

.palette-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.section-divider { border-top: 1px solid var(--color-border); margin: 8px 0; }

.workflow-list-section { flex: 1; padding: 4px 8px; }

.wf-list-item {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--color-text);
  cursor: pointer;
  margin-bottom: 2px;
  overflow: hidden;
}

.wf-list-item:hover { background: var(--color-bg-secondary); }
.wf-list-item.active { background: var(--color-primary-light, #eff6ff); color: var(--color-primary); font-weight: 600; }

.wf-enabled-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.wf-enabled-dot.on { background: #22c55e; }
.wf-enabled-dot.off { background: var(--color-text-muted); }

.wf-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.wf-empty { font-size: 11px; color: var(--color-text-muted); text-align: center; padding: 12px 0; }

/* ---- Canvas ---- */
.canvas-area {
  flex: 1;
  position: relative;
  overflow: hidden;
  background: var(--color-bg-secondary);
}

.vue-flow-canvas {
  width: 100%;
  height: 100%;
}

.canvas-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--color-text-muted);
  pointer-events: none;
  z-index: 5;
}

.canvas-empty p { font-size: 13px; }

.empty-icon {
  width: 72px; height: 72px;
  border-radius: 18px;
  background: var(--color-bg);
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-new-canvas {
  pointer-events: all;
  padding: 7px 16px;
  border-radius: 8px;
  background: var(--color-primary);
  color: #fff;
  font-size: 13px;
  border: none;
  cursor: pointer;
}

.draft-panel {
  width: 280px;
  height: 100%;
  background: var(--color-bg);
  border-left: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
  padding: 14px;
  flex-shrink: 0;
}

.draft-panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.draft-panel-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
}

.draft-panel-subtitle {
  margin-top: 3px;
  font-size: 11px;
  color: var(--color-text-muted);
}

.draft-total-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 28px;
  padding: 0 8px;
  border-radius: 999px;
  background: rgba(99,102,241,0.1);
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 700;
}

.draft-panel-actions {
  display: flex;
  gap: 8px;
}

.draft-action {
  flex: 1;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.draft-action:hover { background: var(--color-bg-tertiary); }
.draft-action.danger { color: #dc2626; }
.draft-action.danger:hover { background: rgba(239,68,68,0.08); border-color: rgba(239,68,68,0.22); }

.draft-section { display: flex; flex-direction: column; gap: 8px; }

.draft-section-label {
  font-size: 10px;
  font-weight: 700;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.draft-blueprint,
.draft-empty {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  font-size: 12px;
  line-height: 1.6;
}

.draft-empty {
  color: var(--color-text-muted);
  border-style: dashed;
}

.draft-stats { display: flex; flex-wrap: wrap; gap: 6px; }

.draft-stat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 8px;
  border-radius: 999px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  font-size: 11px;
  color: var(--color-text-secondary);
}

.draft-change-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.draft-group-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.draft-change-item {
  display: flex;
  gap: 8px;
  padding: 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
}

.draft-change-item.added {
  border-color: rgba(34,197,94,0.22);
  background: rgba(34,197,94,0.06);
}

.draft-change-item.removed {
  border-color: rgba(239,68,68,0.22);
  background: rgba(239,68,68,0.06);
}

.draft-change-item.changed {
  border-color: rgba(234,179,8,0.22);
  background: rgba(234,179,8,0.08);
}

.draft-marker {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--color-bg);
  font-size: 12px;
  font-weight: 700;
  color: var(--color-text-secondary);
  flex-shrink: 0;
}

.draft-change-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.draft-change-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text);
}

.draft-change-detail {
  font-size: 11px;
  color: var(--color-text-muted);
  line-height: 1.5;
}

/* Context menu */
.context-menu {
  position: fixed;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 4px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.15);
  z-index: 1000;
  min-width: 120px;
}

.ctx-item {
  display: block;
  width: 100%;
  padding: 7px 12px;
  text-align: left;
  border: none;
  background: transparent;
  color: var(--color-text);
  font-size: 12px;
  border-radius: 6px;
  cursor: pointer;
}

.ctx-item:hover { background: var(--color-bg-secondary); }
.ctx-item.danger { color: #dc2626; }
.ctx-item.danger:hover { background: rgba(239,68,68,0.1); }

/* ---- Guide section ---- */
.guide-section { padding: 6px 8px; }

.guide-toggle {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  background: transparent;
  border: none;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary);
  cursor: pointer;
  text-align: left;
}
.guide-toggle:hover { background: var(--color-bg-secondary); }
.guide-toggle svg:last-child { margin-left: auto; transition: transform 0.2s; }

.guide-body {
  padding: 6px 4px 4px;
  font-size: 11px;
  color: var(--color-text-muted);
  line-height: 1.5;
}

.guide-steps {
  margin: 0 0 6px 14px;
  padding: 0;
}

.guide-steps li { margin-bottom: 3px; }
.guide-steps strong { color: var(--color-text); }

.guide-tip {
  margin: 0;
  padding: 5px 7px;
  background: var(--color-bg-tertiary, rgba(99,102,241,0.08));
  border-radius: 5px;
  font-size: 10px;
}

.guide-tip code {
  font-size: 10px;
  background: var(--color-bg-secondary);
  padding: 1px 4px;
  border-radius: 3px;
}

/* ---- Palette label ---- */
.palette-label { flex: 1; }

/* ---- Empty actions ---- */
.empty-actions {
  display: flex;
  gap: 8px;
  pointer-events: all;
  margin-top: 4px;
}

.btn-empty-action {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 7px 14px;
  border-radius: 8px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  color: var(--color-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.btn-empty-action:hover { background: var(--color-bg-secondary); }
.btn-empty-action.primary { background: var(--color-primary); color: #fff; border-color: transparent; }
.btn-empty-action.primary:hover { background: var(--color-primary-hover, #4f46e5); }

.history-tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 16px 24px;
}

.history-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
  flex-shrink: 0;
}

.history-title { font-size: 16px; font-weight: 700; color: var(--color-text); }

.history-count {
  padding: 2px 8px;
  border-radius: 10px;
  background: var(--color-bg-secondary);
  font-size: 12px;
  color: var(--color-text-secondary);
}

.btn-clear-history {
  margin-left: auto;
  padding: 5px 10px;
  border-radius: 6px;
  background: transparent;
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
}

.history-empty { text-align: center; color: var(--color-text-muted); padding: 48px 0; font-size: 13px; }

.history-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }

.run-card {
  border: 1px solid var(--color-border);
  border-radius: 10px;
  overflow: hidden;
  background: var(--color-bg-secondary);
}

.run-card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  cursor: pointer;
  font-size: 13px;
}

.run-card-header:hover { background: var(--color-bg-tertiary); }

.run-status-dot {
  width: 8px; height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.run-status-dot.running { background: var(--color-primary); animation: pulse 1s infinite; }
.run-status-dot.completed { background: #22c55e; }
.run-status-dot.failed { background: #ef4444; }

@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

.run-name { flex: 1; font-weight: 600; color: var(--color-text); }
.run-time { color: var(--color-text-muted); font-size: 11px; }
.run-steps { color: var(--color-text-muted); font-size: 11px; }

.run-status-text { font-size: 11px; font-weight: 600; }
.run-status-text.running { color: var(--color-primary); }
.run-status-text.completed { color: #16a34a; }
.run-status-text.failed { color: #dc2626; }

.run-steps-list {
  border-top: 1px solid var(--color-border);
  padding: 8px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.step-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  padding: 3px 0;
}

.step-icon { width: 14px; text-align: center; font-size: 10px; }
.step-row.completed .step-icon { color: #22c55e; }
.step-row.failed .step-icon { color: #dc2626; }
.step-row.running .step-icon { color: var(--color-primary); }

.step-label { font-weight: 500; color: var(--color-text); }
.step-output { color: var(--color-text-muted); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.step-error { color: #dc2626; flex: 1; }


/* ---- Dify-inspired overrides ---- */
.workflow-page {
  background:
    radial-gradient(circle at top left, rgba(99,102,241,0.06), transparent 24%),
    linear-gradient(180deg, rgba(248,250,252,0.98), var(--color-bg));
}

.tab-bar {
  gap: 8px;
  padding: 14px 18px 0;
  border-bottom: none;
  background: transparent;
}

.tab {
  padding: 10px 16px;
  border-radius: 14px 14px 0 0;
  background: rgba(255,255,255,0.72);
  border: 1px solid rgba(148,163,184,0.14);
  border-bottom: none;
  box-shadow: 0 12px 32px rgba(15,23,42,0.04);
}

.tab.active {
  color: var(--color-primary);
  background: rgba(255,255,255,0.92);
  box-shadow: 0 18px 42px rgba(99,102,241,0.08);
}

.canvas-tab,
.history-tab {
  padding: 0 18px 18px;
}

.toolbar {
  margin-top: 12px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px 16px;
  padding: 16px 18px;
  border: 1px solid rgba(148,163,184,0.14);
  border-radius: 20px 20px 0 0;
  background: rgba(255,255,255,0.88);
  box-shadow: 0 18px 42px rgba(15,23,42,0.05);
}

.toolbar-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
}

.draft-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-left: auto;
}

.draft-pill {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.name-input {
  flex: 1 1 340px;
  width: auto;
  min-width: 220px;
  max-width: none;
  padding: 10px 14px;
  border-radius: 14px;
  border-color: rgba(148,163,184,0.16);
  background: rgba(248,250,252,0.92);
  font-size: 18px;
  font-weight: 700;
}

.enabled-toggle {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 10px;
  padding: 0 14px 0 12px;
  min-height: 40px;
  border-radius: 999px;
  border: 1px solid rgba(148,163,184,0.14);
  background: rgba(248,250,252,0.88);
  color: var(--color-text-secondary);
  cursor: pointer;
  user-select: none;
  transition: border-color var(--transition-smooth), background var(--transition-smooth), box-shadow var(--transition-smooth), color var(--transition-smooth);
}

.enabled-toggle input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}

.enabled-toggle__track {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-text-muted) 32%, transparent);
  transition: background var(--transition-smooth);
  flex-shrink: 0;
}

.enabled-toggle__thumb {
  width: 14px;
  height: 14px;
  margin-left: 3px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.18);
  transition: transform var(--transition-smooth);
}

.enabled-toggle__text {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.enabled-toggle.is-enabled {
  color: var(--color-text);
  border-color: color-mix(in srgb, var(--color-primary) 22%, rgba(148,163,184,0.18));
  box-shadow: 0 10px 24px rgba(var(--color-shadow-rgb), 0.08);
}

.enabled-toggle.is-enabled .enabled-toggle__track {
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
}

.enabled-toggle.is-enabled .enabled-toggle__thumb {
  transform: translateX(14px);
}

.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-content: flex-start;
  gap: 8px;
  min-width: 0;
  margin-left: 0;
}

.tb-btn {
  min-height: 40px;
  flex: 0 0 auto;
  white-space: nowrap;
}

.tb-btn svg {
  flex-shrink: 0;
}

.toolbar-meta {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 14px 18px 16px;
  border: 1px solid rgba(148,163,184,0.14);
  border-top: none;
  border-radius: 0 0 20px 20px;
  background: rgba(255,255,255,0.88);
  box-shadow: 0 18px 42px rgba(15,23,42,0.05);
}

.desc-input {
  flex: 1;
  min-width: 0;
  padding: 10px 14px;
  border-radius: 14px;
  border: 1px solid rgba(148,163,184,0.16);
  background: rgba(248,250,252,0.92);
  color: var(--color-text-secondary);
  font-size: 13px;
}

.meta-pills,
.workflow-list-summary {
  display: flex;
  flex-wrap: wrap;
  min-width: 0;
  gap: 8px;
}

.meta-pills {
  justify-content: flex-end;
}

.meta-pill,
.summary-pill {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  background: rgba(248,250,252,0.9);
  border: 1px solid rgba(148,163,184,0.14);
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta-pill.strong {
  color: var(--color-primary);
  background: rgba(99,102,241,0.08);
  border-color: rgba(99,102,241,0.18);
}

.main-area {
  margin-top: 14px;
  min-height: 0;
  gap: 14px;
}

.left-panel,
.canvas-area,
.history-tab--dify {
  border-radius: 20px;
  border: 1px solid rgba(148,163,184,0.14);
  background: rgba(255,255,255,0.88);
  box-shadow: 0 18px 42px rgba(15,23,42,0.05);
}

.left-panel {
  width: 250px;
  min-width: 250px;
  padding: 12px 0;
}

.guide-section--hero {
  margin: 0 10px;
  padding: 0;
  border-radius: 16px;
  background: linear-gradient(135deg, rgba(99,102,241,0.12), rgba(59,130,246,0.08));
  border: 1px solid rgba(99,102,241,0.14);
}

.guide-toggle--hero {
  padding: 12px 14px;
  gap: 10px;
  border-radius: 16px;
}

.guide-toggle-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.guide-toggle-title {
  font-size: 12px;
  font-weight: 700;
  color: var(--color-text);
}

.guide-toggle-subtitle {
  font-size: 11px;
  line-height: 1.55;
  color: var(--color-text-secondary);
  font-weight: 400;
}

.guide-body {
  padding: 0 14px 14px;
}

.palette-section,
.workflow-list-section {
  padding: 4px 10px;
}

.palette-search {
  width: 100%;
  margin-bottom: 12px;
  padding: 9px 12px;
  border-radius: 12px;
  border: 1px solid rgba(148,163,184,0.16);
  background: rgba(248,250,252,0.92);
  color: var(--color-text);
  font-size: 12px;
}

.palette-search:focus,
.desc-input:focus,
.name-input:focus {
  outline: none;
  border-color: rgba(99,102,241,0.24);
  box-shadow: 0 0 0 4px rgba(99,102,241,0.08);
}

.palette-group + .palette-group {
  margin-top: 10px;
}

.palette-group-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.palette-card--dify {
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 8px;
  padding: 10px 12px;
  border-radius: 14px;
  border-color: rgba(148,163,184,0.14);
  background: rgba(248,250,252,0.92);
}

.palette-card--dify:hover {
  border-color: rgba(99,102,241,0.24);
  background: rgba(255,255,255,0.96);
  box-shadow: 0 12px 28px rgba(99,102,241,0.08);
}

.palette-card-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.palette-desc {
  font-size: 11px;
  line-height: 1.5;
  color: var(--color-text-muted);
}

.palette-empty {
  padding: 14px 12px;
  border-radius: 14px;
  border: 1px dashed rgba(148,163,184,0.18);
  background: rgba(248,250,252,0.7);
  font-size: 12px;
  color: var(--color-text-muted);
  text-align: center;
}

.workflow-list-summary {
  margin-bottom: 10px;
}

.wf-list-item {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid transparent;
}

.wf-list-item.active {
  border-color: rgba(99,102,241,0.22);
  box-shadow: 0 10px 24px rgba(99,102,241,0.08);
}

.canvas-area {
  min-width: 0;
  min-height: 540px;
  background:
    radial-gradient(circle at top, rgba(99,102,241,0.04), transparent 32%),
    linear-gradient(180deg, rgba(241,245,249,0.95), rgba(248,250,252,0.9));
}

:deep(.vue-flow__controls) {
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 10px 30px rgba(15,23,42,0.08);
}

:deep(.vue-flow__controls-button) {
  background: rgba(255,255,255,0.92);
  border-bottom-color: rgba(148,163,184,0.12);
}

:deep(.vue-flow__minimap) {
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 12px 28px rgba(15,23,42,0.08);
  background: rgba(255,255,255,0.84);
}

.draft-panel {
  min-width: 300px;
  background: rgba(255,255,255,0.9);
  border-radius: 20px;
  border-left: none;
  border: 1px solid rgba(148,163,184,0.14);
  box-shadow: 0 18px 42px rgba(15,23,42,0.05);
}

.history-tab--dify {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 18px;
}

.history-header--dify {
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 14px;
}

.history-subtitle {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-muted);
}

.history-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.history-empty--dify {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 18px;
  border: 1px dashed rgba(148,163,184,0.18);
  background: rgba(248,250,252,0.72);
}

.history-layout {
  min-height: 0;
  flex: 1;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 14px;
  overflow: hidden;
}

.history-run-list,
.history-detail {
  min-height: 0;
  overflow: auto;
  border-radius: 18px;
  border: 1px solid rgba(148,163,184,0.12);
  background: rgba(248,250,252,0.76);
}

.history-run-list {
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.run-card--list {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border: 1px solid rgba(148,163,184,0.14);
  border-radius: 16px;
  background: rgba(255,255,255,0.92);
  cursor: pointer;
  text-align: left;
}

.run-card--list.active {
  border-color: rgba(99,102,241,0.24);
  background: rgba(99,102,241,0.08);
  box-shadow: 0 12px 28px rgba(99,102,241,0.08);
}

.run-card-copy {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.history-detail {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.history-detail-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.history-summary-card {
  padding: 14px;
  border-radius: 16px;
  border: 1px solid rgba(148,163,184,0.12);
  background: rgba(255,255,255,0.92);
}

.history-summary-label {
  display: block;
  margin-bottom: 6px;
  font-size: 11px;
  color: var(--color-text-muted);
}

.history-summary-value {
  font-size: 18px;
  line-height: 1;
  color: var(--color-text);
}

.history-detail-title {
  font-size: 12px;
  font-weight: 700;
  color: var(--color-text-secondary);
}

.run-steps-list--dify {
  gap: 10px;
  padding: 0;
  border-top: none;
}

.step-row--dify {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
  padding: 14px;
  border-radius: 16px;
  border: 1px solid rgba(148,163,184,0.12);
  background: rgba(255,255,255,0.94);
}

.step-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.step-copy {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.step-status-badge {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: rgba(148,163,184,0.12);
  color: var(--color-text-muted);
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
}

.step-detail {
  margin: 0;
  max-height: 220px;
  overflow: auto;
  padding: 12px;
  border-radius: 12px;
  background: rgba(248,250,252,0.86);
  color: var(--color-text-secondary);
  font-size: 11px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.step-row--dify.failed .step-detail {
  background: rgba(254,242,242,0.92);
  color: #b91c1c;
}

@media (max-width: 1480px) {
  .left-panel {
    width: 220px;
    min-width: 220px;
  }

  .draft-panel {
    min-width: 256px;
  }
}

@media (max-width: 1320px) {
  .toolbar {
    grid-template-columns: 1fr;
  }

  .toolbar-main {
    width: 100%;
  }

  .draft-summary {
    margin-left: 0;
  }

  .toolbar-actions {
    justify-content: flex-start;
  }

  .toolbar-meta {
    grid-template-columns: 1fr;
    align-items: stretch;
  }

  .history-layout {
    grid-template-columns: 1fr;
  }

  .history-detail-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1240px) {
  .main-area {
    flex-wrap: wrap;
    align-content: flex-start;
    overflow: auto;
  }

  .left-panel {
    flex: 1 1 260px;
    width: auto;
    min-width: 260px;
    max-width: 320px;
    max-height: 520px;
  }

  .canvas-area {
    flex: 999 1 420px;
    min-height: 520px;
  }

  .draft-panel {
    flex: 1 1 100%;
    width: 100%;
    min-width: 0;
    max-height: 360px;
  }
}

@media (max-width: 960px) {
  .tab-bar {
    padding: 12px 12px 0;
    overflow-x: auto;
  }

  .canvas-tab,
  .history-tab {
    padding: 0 12px 12px;
  }

  .toolbar,
  .toolbar-meta,
  .history-tab--dify {
    padding-left: 14px;
    padding-right: 14px;
  }

  .toolbar {
    margin-top: 10px;
  }

  .toolbar-main {
    align-items: stretch;
  }

  .name-input {
    flex-basis: 100%;
    width: 100%;
    min-width: 0;
    font-size: 16px;
  }

  .draft-summary {
    width: 100%;
  }

  .toolbar-actions {
    width: 100%;
  }

  .tb-btn {
    flex: 1 1 calc(50% - 8px);
    justify-content: center;
    min-width: 140px;
  }

  .main-area {
    flex-direction: column;
    flex-wrap: nowrap;
  }

  .left-panel,
  .canvas-area,
  .draft-panel {
    width: 100%;
    min-width: 0;
    max-width: none;
  }

  .left-panel,
  .draft-panel {
    max-height: none;
  }

  .canvas-area {
    min-height: 420px;
  }
}

@media (max-width: 640px) {
  .toolbar-actions .tb-btn {
    flex-basis: 100%;
    min-width: 0;
  }

  .history-header--dify {
    flex-direction: column;
  }

  .history-header-actions {
    width: 100%;
    margin-left: 0;
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .history-detail-summary {
    grid-template-columns: 1fr;
  }
}


[data-theme='dark'] .workflow-page {
  background:
    radial-gradient(circle at top, color-mix(in srgb, var(--color-primary) 10%, transparent) 0%, transparent 34%),
    linear-gradient(180deg, var(--surface-base) 0%, var(--color-bg) 100%);
}

[data-theme='dark'] .tab-bar,
[data-theme='dark'] .toolbar,
[data-theme='dark'] .toolbar-meta {
  border-color: var(--border-float);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 96%, rgba(255, 255, 255, 0.04) 4%) 0%, color-mix(in srgb, var(--surface-card-muted) 98%, rgba(0, 0, 0, 0.1) 2%) 100%);
  box-shadow: var(--shadow-card-soft);
}

[data-theme='dark'] .tab {
  color: var(--color-text-secondary);
}

[data-theme='dark'] .tab:hover {
  color: var(--color-text);
  background: color-mix(in srgb, var(--color-primary) 9%, var(--surface-card-muted));
}

[data-theme='dark'] .tab.active {
  color: var(--color-text);
  border-bottom-color: transparent;
  background: color-mix(in srgb, var(--color-primary) 12%, var(--surface-card-strong));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 18%, transparent);
}

[data-theme='dark'] .history-badge,
[data-theme='dark'] .draft-pill,
[data-theme='dark'] .meta-pill.strong {
  color: #fff;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
  box-shadow: 0 10px 24px color-mix(in srgb, var(--color-primary) 24%, transparent);
}

[data-theme='dark'] .name-input,
[data-theme='dark'] .desc-input,
[data-theme='dark'] .palette-search {
  border-color: var(--border-float);
  background: color-mix(in srgb, var(--surface-card-muted) 96%, transparent);
  color: var(--color-text);
}

[data-theme='dark'] .left-panel,
[data-theme='dark'] .canvas-area,
[data-theme='dark'] .history-tab--dify,
[data-theme='dark'] .draft-panel {
  border-color: var(--border-float);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 95%, rgba(255, 255, 255, 0.05) 5%) 0%, color-mix(in srgb, var(--surface-card-muted) 98%, rgba(0, 0, 0, 0.1) 2%) 100%);
  box-shadow: var(--shadow-card-soft);
}

[data-theme='dark'] .guide-section--hero {
  background: linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 14%, var(--surface-card-strong)) 0%, color-mix(in srgb, var(--surface-card-muted) 96%, transparent) 100%);
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--border-float));
}

[data-theme='dark'] .palette-card--dify,
[data-theme='dark'] .wf-list-item,
[data-theme='dark'] .history-run-list,
[data-theme='dark'] .history-detail,
[data-theme='dark'] .history-empty--dify {
  border-color: var(--border-float);
  background: color-mix(in srgb, var(--surface-card-muted) 94%, transparent);
  color: var(--color-text);
}

[data-theme='dark'] .wf-list-item.active,
[data-theme='dark'] .palette-card--dify:hover {
  border-color: color-mix(in srgb, var(--color-primary) 22%, var(--border-float));
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card-muted));
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.24);
}

[data-theme='dark'] .tb-btn {
  border-color: var(--border-float);
  background: color-mix(in srgb, var(--surface-card-muted) 96%, transparent);
  color: var(--color-text-secondary);
}

[data-theme='dark'] .tb-btn:hover {
  color: var(--color-text);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card-muted));
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--border-float));
}

[data-theme='dark'] .tb-btn.primary,
[data-theme='dark'] .tb-btn.success {
  border-color: transparent;
}

[data-theme='dark'] .meta-pill,
[data-theme='dark'] .summary-pill {
  border-color: var(--border-float);
  background: color-mix(in srgb, var(--surface-card-muted) 94%, transparent);
  color: var(--color-text-secondary);
}

[data-theme='dark'] .canvas-area {
  background:
    radial-gradient(circle at top, color-mix(in srgb, var(--color-primary) 12%, transparent) 0%, transparent 34%),
    linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 96%, transparent) 0%, color-mix(in srgb, var(--surface-base) 98%, transparent) 100%);
}

[data-theme='dark'] .enabled-toggle {
  border-color: var(--border-float);
  background: color-mix(in srgb, var(--surface-card-muted) 96%, transparent);
  color: var(--color-text-secondary);
}

[data-theme='dark'] .enabled-toggle__track {
  background: color-mix(in srgb, var(--color-text-muted) 28%, var(--surface-card-strong));
}

[data-theme='dark'] .enabled-toggle.is-enabled {
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card-muted));
  border-color: color-mix(in srgb, var(--color-primary) 22%, var(--border-float));
}

[data-theme='dark'] :deep(.vue-flow__controls),
[data-theme='dark'] :deep(.vue-flow__minimap) {
  box-shadow: 0 18px 36px rgba(0, 0, 0, 0.28);
  background: color-mix(in srgb, var(--surface-card-strong) 96%, transparent);
}

[data-theme='dark'] :deep(.vue-flow__controls-button) {
  background: color-mix(in srgb, var(--surface-card-muted) 96%, transparent);
  border-bottom-color: var(--border-float);
  color: var(--color-text);
}

</style>
