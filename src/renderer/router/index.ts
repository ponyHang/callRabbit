import { createRouter, createWebHashHistory } from 'vue-router'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'chat',
      component: () => import('../views/ChatView.vue')
    },
    {
      path: '/setup',
      name: 'setup',
      component: () => import('../views/SetupView.vue')
    },
    {
      path: '/models',
      name: 'models',
      component: () => import('../views/ModelConfigView.vue')
    },
    {
      path: '/roles',
      name: 'roles',
      component: () => import('../views/RoleView.vue')
    },
    {
      path: '/memory',
      name: 'memory',
      component: () => import('../views/MemoryView.vue')
    },
    {
      path: '/integrations',
      name: 'integrations',
      component: () => import('../views/IntegrationView.vue')
    },
    {
      path: '/skills',
      name: 'skills',
      component: () => import('../views/SkillsModuleView.vue')
    },
    {
      path: '/skills-hub',
      redirect: to => ({
        path: '/skills',
        query: { ...to.query, tab: 'hub' }
      })
    },
    {
      path: '/agents',
      name: 'agents',
      component: () => import('../views/AgentCenterView.vue')
    },
    {
      path: '/workflows',
      name: 'workflows',
      component: () => import('../views/WorkflowView.vue')
    },
    {
      path: '/knowledge',
      name: 'knowledge',
      component: () => import('../views/KnowledgeBaseView.vue')
    },
    {
      path: '/dispatch-center',
      name: 'dispatch-center',
      component: () => import('../views/DispatchCenterView.vue')
    },
    {
      path: '/platforms',
      name: 'platforms',
      component: () => import('../views/PlatformHubView.vue')
    },
    {
      path: '/safety',
      name: 'safety',
      component: () => import('../views/SafetyView.vue')
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('../views/SettingsView.vue')
    }
  ]
})

export default router
