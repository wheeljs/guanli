import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faArrowDown,
  faArrowLeft,
  faArrowUp,
  faCalendarDays,
  faCaretDown,
  faCheck,
  faChevronDown,
  faChevronRight,
  faCopy,
  faEllipsis,
  faGear,
  faImage,
  faLocationDot,
  faMagnifyingGlass,
  faPen,
  faPlus,
  faRotateLeft,
  faShuffle,
  faStar,
  faStarHalfStroke,
  faTag,
  faTags,
  faTicket,
  faTrashCan,
  faXmark,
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
  'arrow-left': faArrowLeft,
  'arrow-up': faArrowUp,
  'arrow-down': faArrowDown,
  'chevron-down': faChevronDown,
  'chevron-right': faChevronRight,
  'rotate-left': faRotateLeft,
  check: faCheck,
  xmark: faXmark,
  pen: faPen,
  copy: faCopy,
  star: faStar,
  'star-half-stroke': faStarHalfStroke,
  'magnifying-glass': faMagnifyingGlass,
  'location-dot': faLocationDot,
  'calendar-days': faCalendarDays,
  ticket: faTicket,
  tag: faTag,
  tags: faTags,
  image: faImage,
  shuffle: faShuffle,
} as const satisfies Record<string, IconDefinition>

export type IconName = keyof typeof icons
