import { createWebHistory, createRouter } from 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    /** 浏览器标题；渲染页面时配合路由切换更新 */
    title?: string
  }
}

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'show-list',
      component: () => import('@/ui/pages/ShowListPage.vue'),
      meta: { title: '演迹' },
    },
    {
      path: '/shows/new',
      name: 'show-new',
      component: () => import('@/ui/pages/ShowEditorPage.vue'),
      meta: { title: '新建演出' },
    },
    {
      path: '/shows/:id',
      name: 'show-detail',
      component: () => import('@/ui/pages/ShowDetailPage.vue'),
      meta: { title: '演出详情' },
    },
    {
      path: '/shows/:id/edit',
      name: 'show-edit',
      component: () => import('@/ui/pages/ShowEditorPage.vue'),
      meta: { title: '编辑演出' },
    },
    {
      path: '/trash',
      name: 'trash',
      component: () => import('@/ui/pages/TrashPage.vue'),
      meta: { title: '回收站' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/ui/pages/SettingsPage.vue'),
      meta: { title: '设置' },
    },
    {
      path: '/settings/fields',
      name: 'field-settings',
      component: () => import('@/ui/pages/FieldSettingsPage.vue'),
      meta: { title: '页面字段配置' },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · 演迹` : '演迹'
})
