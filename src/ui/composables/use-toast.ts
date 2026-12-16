import { ref, type Ref } from 'vue'

export type ToastTone = 'info' | 'success' | 'error'

export interface ToastItem {
  id: number
  message: string
  tone: ToastTone
}

const toasts = ref<ToastItem[]>([])
let seed = 0

export function dismissToast(id: number): void {
  toasts.value = toasts.value.filter((toast) => toast.id !== id)
}

/** 全局轻提示；页面通过 ToastHost 统一渲染 */
export function showToast(message: string, tone: ToastTone = 'info', duration = 2600): void {
  const id = ++seed
  toasts.value = [...toasts.value, { id, message, tone }]
  globalThis.setTimeout(() => dismissToast(id), duration)
}

export function useToasts(): Ref<ToastItem[]> {
  return toasts
}
