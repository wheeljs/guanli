import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { installServices } from '@/app/providers'
import { router } from '@/app/router'
import './style.css'
import App from './App.vue'

const app = createApp(App)

app.use(createPinia())
app.use(router)

// 数据层端口在 M2 接入；先注入空集合，UI 一律通过 useServices() 取用。
installServices(app, {})

app.mount('#app')
