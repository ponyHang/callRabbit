<script setup lang="ts">
import { provide, ref } from 'vue'
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'

const sidebarOpen = ref(false)
provide('sidebarOpen', sidebarOpen)

function toggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value
}

function closeSidebar() {
  sidebarOpen.value = false
}

provide('toggleSidebar', toggleSidebar)
provide('closeSidebar', closeSidebar)
</script>

<template>
  <div class="app-layout">
    <AppSidebar :sidebar-open="sidebarOpen" @close="closeSidebar" />

    <div v-if="sidebarOpen" class="sidebar-overlay" @click="closeSidebar" />

    <div class="app-main">
      <AppHeader @toggle-sidebar="toggleSidebar" />
      <main class="app-content">
        <div class="app-content-shell">
          <router-view v-slot="{ Component, route }">
            <Transition name="page-shell" mode="out-in" appear>
              <keep-alive>
                <component :is="Component" :key="route.name ?? route.path" class="app-route-view" />
              </keep-alive>
            </Transition>
          </router-view>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
.app-layout {
  display: flex;
  gap: 16px;
  width: 100vw;
  height: 100vh;
  padding: 16px;
  overflow: hidden;
  background: var(--surface-page);
}

.app-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-float);
  border-radius: 30px;
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  box-shadow: var(--shadow-card-medium);
  backdrop-filter: blur(16px);
}

.app-content {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: transparent;
}

.app-content-shell {
  position: relative;
  min-height: 100%;
  padding: 0 0 clamp(14px, 1.8vw, 20px);
  isolation: isolate;
}

.app-route-view {
  min-height: 100%;
  backface-visibility: hidden;
  transform-origin: 50% 0;
  will-change: transform, opacity, filter;
}

.page-shell-enter-active,
.page-shell-leave-active {
  transition:
    opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.42s cubic-bezier(0.22, 1, 0.36, 1),
    filter 0.28s ease;
}

.page-shell-enter-from {
  opacity: 0;
  transform: translate3d(0, 22px, 0) scale(0.992);
  filter: blur(10px);
}

.page-shell-enter-to,
.page-shell-leave-from {
  opacity: 1;
  transform: translate3d(0, 0, 0) scale(1);
  filter: blur(0);
}

.page-shell-leave-to {
  opacity: 0;
  transform: translate3d(0, -14px, 0) scale(0.996);
  filter: blur(8px);
  pointer-events: none;
}

.sidebar-overlay {
  position: fixed;
  inset: 0;
  z-index: 210;
  background: color-mix(in srgb, var(--color-overlay) 86%, transparent);
  backdrop-filter: blur(8px);
}

@media (max-width: 899px) {
  .app-layout {
    padding: 12px;
    gap: 0;
  }

  .app-main {
    border-radius: 24px;
  }

  .app-content-shell {
    padding: 0 0 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .app-route-view {
    will-change: auto;
  }

  .page-shell-enter-active,
  .page-shell-leave-active {
    transition: none;
  }

  .page-shell-enter-from,
  .page-shell-leave-to {
    opacity: 1;
    transform: none;
    filter: none;
  }
}
</style>
