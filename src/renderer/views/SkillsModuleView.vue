<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SkillsManageView from './SkillsView.vue'
import SkillsHubView from './SkillsHubView.vue'

type SkillsTab = 'installed' | 'hub'

const route = useRoute()
const router = useRouter()

const activeTab = computed<SkillsTab>(() => route.query.tab === 'hub' ? 'hub' : 'installed')

async function switchTab(tab: SkillsTab) {
  if (tab === activeTab.value) return

  const query = { ...route.query }
  if (tab === 'hub') {
    query.tab = 'hub'
  } else {
    delete query.tab
  }

  await router.replace({ path: '/skills', query })
}
</script>

<template>
  <div class="skills-module-view">
    <section class="skills-workbench-shell">
      <header class="skills-workbench-hero">
        <div class="skills-workbench-copy">
          <span class="skills-workbench-kicker">Capability Studio</span>
          <h1 class="skills-workbench-title">技能工作台</h1>
          <p class="skills-workbench-desc">
            在这里统一管理已安装技能和在线技能中心。
            默认页支持直接粘贴安装命令，一装即用；安装后的 skill 会马上进入 GoRabbit 当前运行时，并参与聊天中的自动匹配。
          </p>
        </div>

        <div class="skills-workbench-tabs">
          <button
            type="button"
            class="skills-workbench-tab"
            :class="{ active: activeTab === 'installed' }"
            @click="switchTab('installed')"
          >
            <span class="skills-workbench-tab-label">已安装技能</span>
            <span class="skills-workbench-tab-desc">查看、启停和命令式安装</span>
          </button>
          <button
            type="button"
            class="skills-workbench-tab"
            :class="{ active: activeTab === 'hub' }"
            @click="switchTab('hub')"
          >
            <span class="skills-workbench-tab-label">技能中心</span>
            <span class="skills-workbench-tab-desc">浏览推荐与远程技能包</span>
          </button>
        </div>
      </header>

      <Transition name="module-panel" mode="out-in">
        <div :key="activeTab" class="skills-workbench-stage">
          <SkillsManageView v-if="activeTab === 'installed'" />
          <SkillsHubView v-else />
        </div>
      </Transition>
    </section>
  </div>
</template>

<style scoped>
.skills-module-view {
  min-height: 100%;
  width: 100%;
}

.skills-workbench-shell {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.skills-workbench-hero {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding: 26px 28px 24px;
  border-radius: 32px;
  border: none;
  background:
    radial-gradient(circle at top right, color-mix(in srgb, var(--color-primary) 18%, transparent) 0%, transparent 34%),
    radial-gradient(circle at bottom left, color-mix(in srgb, var(--color-primary-light) 18%, transparent) 0%, transparent 28%),
    linear-gradient(145deg, color-mix(in srgb, var(--color-bg-secondary) 97%, white 3%) 0%, color-mix(in srgb, var(--color-bg-secondary) 91%, var(--color-primary-light) 9%) 100%);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 70%, transparent),
    0 22px 48px color-mix(in srgb, var(--color-shadow-rgb) 15%, transparent);
}

.skills-workbench-hero::after {
  content: '';
  position: absolute;
  top: -96px;
  right: -72px;
  width: 240px;
  height: 240px;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--color-primary) 14%, white) 0%, transparent 70%);
  pointer-events: none;
}

.skills-workbench-copy,
.skills-workbench-tabs {
  position: relative;
  z-index: 1;
}

.skills-workbench-copy {
  max-width: 720px;
}

.skills-workbench-kicker {
  display: inline-flex;
  align-items: center;
  padding: 6px 10px;
  margin-bottom: 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.skills-workbench-title {
  font-size: clamp(24px, 3vw, 34px);
  line-height: 1.15;
  color: var(--color-text);
}

.skills-workbench-desc {
  margin-top: 10px;
  max-width: 720px;
  color: var(--color-text-secondary);
  font-size: 14px;
  line-height: 1.72;
}

.skills-workbench-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  width: min(100%, 460px);
  padding: 10px;
  border-radius: 24px;
  border: none;
  background: color-mix(in srgb, white 60%, var(--color-bg-secondary) 40%);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 72%, transparent),
    0 14px 28px color-mix(in srgb, var(--color-shadow-rgb) 8%, transparent);
  backdrop-filter: blur(16px);
}

.skills-workbench-tab {
  appearance: none;
  min-width: 0;
  padding: 16px 18px;
  border: 1px solid transparent;
  border-radius: 18px;
  background: transparent;
  color: var(--color-text-muted);
  text-align: left;
  transition:
    transform 0.18s ease,
    background 0.18s ease,
    box-shadow 0.18s ease,
    color 0.18s ease;
}

.skills-workbench-tab:hover {
  transform: translateY(-1px);
  color: var(--color-text);
  background: color-mix(in srgb, var(--color-bg-secondary) 88%, transparent);
}

.skills-workbench-tab.active {
  color: var(--color-text);
  border-color: color-mix(in srgb, var(--color-primary) 22%, var(--color-border));
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--color-primary-light) 62%, var(--color-bg-secondary) 38%) 0%, color-mix(in srgb, var(--color-bg-secondary) 94%, white 6%) 100%);
  box-shadow:
    0 16px 32px color-mix(in srgb, var(--color-primary) 16%, transparent),
    inset 0 1px 0 color-mix(in srgb, white 55%, transparent);
}

.skills-workbench-tab-label {
  display: block;
  font-size: 14px;
  font-weight: 700;
}

.skills-workbench-tab-desc {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: var(--color-text-muted);
}

.skills-workbench-tab.active .skills-workbench-tab-desc {
  color: var(--color-text-secondary);
}

.skills-workbench-stage {
  min-height: 0;
}

.module-panel-enter-active,
.module-panel-leave-active {
  transition: opacity 0.24s ease, transform 0.24s ease;
}

.module-panel-enter-from,
.module-panel-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.985);
}

@media (max-width: 860px) {
  .skills-module-view {
    padding: 20px 16px 24px;
  }

  .skills-workbench-hero {
    padding: 20px;
  }

  .skills-workbench-tabs {
    width: 100%;
    grid-template-columns: 1fr;
  }

  .skills-workbench-tab {
    width: 100%;
  }
}
</style>
