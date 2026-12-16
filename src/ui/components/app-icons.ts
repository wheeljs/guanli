import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faCaretDown,
  faEllipsis,
  faGear,
  faPlus,
  faTrashCan,
} from '@fortawesome/free-solid-svg-icons'

/**
 * 按名注册用到的 FontAwesome 图标，只打包这里列出的图标。
 * 新增图标时在此 import 并加一行。
 */
export const icons = {
  plus: faPlus,
  trash: faTrashCan,
  gear: faGear,
  ellipsis: faEllipsis,
  'caret-down': faCaretDown,
} as const satisfies Record<string, IconDefinition>

export type IconName = keyof typeof icons
