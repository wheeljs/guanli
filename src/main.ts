import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { installServices } from '@/app/providers'
import { router } from '@/app/router'
import { createLocalDataLayer } from '@/data/local'
import './style.css'
import App from './App.vue'

async function bootstrap(): Promise<void> {
  const layer = await createLocalDataLayer()
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  installServices(app, layer)
  app.mount('#app')
}

void bootstrap()
