<script setup lang="ts">
interface TemplateNode {
  id: string
  type: 'start' | 'end' | 'agent' | 'skill' | 'condition' | 'webhook'
  label: string
  config: Record<string, any>
  position: { x: number; y: number }
}

interface TemplateEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string
}

export interface WorkflowTemplate {
  name: string
  description: string
  icon: string
  tags: string[]
  nodes: TemplateNode[]
  edges: TemplateEdge[]
}

const emit = defineEmits<{
  (e: 'use', template: WorkflowTemplate): void
  (e: 'close'): void
}>()

const TEMPLATES: WorkflowTemplate[] = [
  {
    name: '代码审查与优化',
    description: '自动分析代码问题、提出优化方案并生成说明文档',
    icon: 'code',
    tags: ['开发', '代码', '文档'],
    nodes: [
      { id: 'start', type: 'start', label: '开始', config: {}, position: { x: 200, y: 50 } },
      { id: 'n1', type: 'agent', label: '分析代码问题', config: { prompt: '请仔细分析以下代码，找出潜在的问题、性能瓶颈和安全漏洞：{{output}}' }, position: { x: 200, y: 160 } },
      { id: 'n2', type: 'agent', label: '提出优化方案', config: { prompt: '基于以下分析结果，提出具体的优化方案和重构建议：{{output}}' }, position: { x: 200, y: 290 } },
      { id: 'n3', type: 'agent', label: '生成说明文档', config: { prompt: '根据优化方案生成简洁的技术文档和修改说明：{{output}}' }, position: { x: 200, y: 420 } },
      { id: 'end', type: 'end', label: '完成', config: {}, position: { x: 200, y: 550 } }
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'n1' },
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'n3' },
      { id: 'e4', source: 'n3', target: 'end' }
    ]
  },
  {
    name: '研究报告生成',
    description: '搜索资料、整理数据，自动生成结构化研究报告',
    icon: 'research',
    tags: ['研究', '报告', '分析'],
    nodes: [
      { id: 'start', type: 'start', label: '开始', config: {}, position: { x: 200, y: 50 } },
      { id: 'n1', type: 'agent', label: '搜索相关信息', config: { prompt: '请搜索以下主题的相关信息，整理出关键事实和数据：{{output}}' }, position: { x: 200, y: 160 } },
      { id: 'n2', type: 'agent', label: '整理分析数据', config: { prompt: '对以下信息进行分类整理，提炼核心要点：{{output}}' }, position: { x: 200, y: 290 } },
      { id: 'n3', type: 'agent', label: '生成研究报告', config: { prompt: '基于整理好的数据，生成包含摘要、正文、结论的完整研究报告：{{output}}' }, position: { x: 200, y: 420 } },
      { id: 'end', type: 'end', label: '完成', config: {}, position: { x: 200, y: 550 } }
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'n1' },
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'n3' },
      { id: 'e4', source: 'n3', target: 'end' }
    ]
  },
  {
    name: '数据分析流水线',
    description: '清洗数据、统计分析，生成可视化洞察报告',
    icon: 'chart',
    tags: ['数据', '分析', '统计'],
    nodes: [
      { id: 'start', type: 'start', label: '开始', config: {}, position: { x: 200, y: 50 } },
      { id: 'n1', type: 'agent', label: '数据清洗', config: { prompt: '请对以下数据进行清洗处理，去除异常值和格式问题：{{output}}' }, position: { x: 200, y: 160 } },
      { id: 'n2', type: 'agent', label: '统计分析', config: { prompt: '对清洗后的数据进行统计分析，找出关键趋势和规律：{{output}}' }, position: { x: 200, y: 290 } },
      { id: 'n3', type: 'agent', label: '生成洞察报告', config: { prompt: '基于分析结果生成包含图表描述、关键发现和建议的洞察报告：{{output}}' }, position: { x: 200, y: 420 } },
      { id: 'end', type: 'end', label: '完成', config: {}, position: { x: 200, y: 550 } }
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'n1' },
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'n3' },
      { id: 'e4', source: 'n3', target: 'end' }
    ]
  },
  {
    name: '周报自动生成',
    description: '汇总本周工作内容，自动生成规范的周报',
    icon: 'report',
    tags: ['办公', '周报', '总结'],
    nodes: [
      { id: 'start', type: 'start', label: '开始', config: {}, position: { x: 200, y: 50 } },
      { id: 'n1', type: 'agent', label: '整理工作内容', config: { prompt: '请将以下工作内容整理分类，按项目和优先级归组：{{output}}' }, position: { x: 200, y: 160 } },
      { id: 'n2', type: 'agent', label: '提炼重点成果', config: { prompt: '从整理好的工作内容中，提炼本周重要成果和亮点：{{output}}' }, position: { x: 200, y: 290 } },
      { id: 'n3', type: 'agent', label: '生成周报', config: { prompt: '根据以上内容生成规范周报（本周完成、遇到问题、下周计划）：{{output}}' }, position: { x: 200, y: 420 } },
      { id: 'end', type: 'end', label: '完成', config: {}, position: { x: 200, y: 550 } }
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'n1' },
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'n3' },
      { id: 'e4', source: 'n3', target: 'end' }
    ]
  },
  {
    name: '多语言内容创作',
    description: '创作中文内容后自动翻译为英文，适合双语发布',
    icon: 'translate',
    tags: ['翻译', '内容', '创作'],
    nodes: [
      { id: 'start', type: 'start', label: '开始', config: {}, position: { x: 200, y: 50 } },
      { id: 'n1', type: 'agent', label: '创作中文内容', config: { prompt: '请根据以下主题创作一篇高质量的中文内容，要求内容丰富、结构清晰：{{output}}' }, position: { x: 200, y: 160 } },
      { id: 'n2', type: 'agent', label: '翻译为英文', config: { prompt: '请将以下中文内容翻译为地道流畅的英文，保持原文风格：{{output}}' }, position: { x: 200, y: 290 } },
      { id: 'end', type: 'end', label: '完成', config: {}, position: { x: 200, y: 420 } }
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'n1' },
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'end' }
    ]
  }
]

function stepCount(t: WorkflowTemplate): number {
  return t.nodes.filter(n => n.type !== 'start' && n.type !== 'end').length
}
</script>

<template>
  <div class="gallery-overlay" @click.self="emit('close')">
    <div class="gallery-modal">
      <div class="gallery-header">
        <div class="gallery-title-row">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>
          <span>工作流模板库</span>
        </div>
        <p class="gallery-sub">选择一个模板快速开始，所有节点均可自由编辑</p>
        <button class="close-btn" @click="emit('close')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      <div class="gallery-grid">
        <div v-for="tpl in TEMPLATES" :key="tpl.name" class="tpl-card">
          <div class="tpl-icon-row">
            <div class="tpl-icon">
              <svg v-if="tpl.icon === 'code'" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
              <svg v-else-if="tpl.icon === 'research'" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
              <svg v-else-if="tpl.icon === 'chart'" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>
              <svg v-else-if="tpl.icon === 'report'" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>
              <svg v-else-if="tpl.icon === 'translate'" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>
            </div>
            <div class="tpl-tags">
              <span v-for="tag in tpl.tags" :key="tag" class="tpl-tag">{{ tag }}</span>
            </div>
          </div>
          <h3 class="tpl-name">{{ tpl.name }}</h3>
          <p class="tpl-desc">{{ tpl.description }}</p>
          <div class="tpl-footer">
            <span class="tpl-steps">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="9" y="15" width="6" height="6" rx="1"/><path d="M6 9v3a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V9"/></svg>
              {{ stepCount(tpl) }} 个 Agent 节点
            </span>
            <button class="btn-use" @click="emit('use', tpl)">使用此模板</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gallery-overlay {
  position: fixed;
  inset: 0;
  background: var(--color-overlay);
  backdrop-filter: blur(10px);
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.gallery-modal {
  background: linear-gradient(
    150deg,
    color-mix(in srgb, var(--color-bg-secondary) 95%, white 5%) 0%,
    var(--color-bg-secondary) 100%
  );
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  width: 100%;
  max-width: 820px;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: var(--shadow-lg);
  animation: tpl-gallery-enter 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes tpl-gallery-enter {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.975);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.gallery-header {
  padding: 20px 22px 15px;
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
  position: relative;
}

.gallery-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-text);
  margin-bottom: 4px;
}

.gallery-sub {
  font-size: 12px;
  color: var(--color-text-muted);
  margin: 0;
}

.close-btn {
  position: absolute;
  top: 14px;
  right: 16px;
  padding: 7px;
  border: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-bg-secondary) 94%, var(--color-primary) 6%);
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--transition-smooth);
}

.close-btn:hover {
  border-color: color-mix(in srgb, var(--color-primary) 34%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-bg-secondary));
  color: var(--color-primary);
}

.gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 14px;
  padding: 18px 22px 22px;
  overflow-y: auto;
}

.tpl-card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 16px;
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--color-bg-secondary) 97%, white 3%) 0%,
    var(--color-bg-secondary) 100%
  );
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: all var(--transition-smooth);
  box-shadow: var(--shadow-sm);
}

.tpl-card:hover {
  border-color: color-mix(in srgb, var(--color-primary) 34%, var(--color-border));
  box-shadow: 0 12px 28px color-mix(in srgb, var(--color-primary) 14%, transparent);
  transform: translateY(-1px);
}

.tpl-icon-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tpl-icon {
  width: 38px;
  height: 38px;
  border-radius: 9px;
  background: var(--color-primary-light, #eff6ff);
  color: var(--color-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tpl-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.tpl-tag {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--color-bg-tertiary, #f1f5f9);
  color: var(--color-text-muted);
  font-weight: 500;
}

.tpl-name {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-text);
  margin: 0;
}

.tpl-desc {
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
  margin: 0;
  flex: 1;
}

.tpl-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
}

.tpl-steps {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-muted);
}

.btn-use {
  padding: 7px 13px;
  border-radius: var(--radius);
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
  color: #fff;
  font-size: 12px;
  font-weight: 620;
  border: none;
  cursor: pointer;
  box-shadow: 0 8px 18px color-mix(in srgb, var(--color-primary) 26%, transparent);
  transition: all var(--transition-smooth);
}

.btn-use:hover { filter: brightness(1.05); }
</style>
