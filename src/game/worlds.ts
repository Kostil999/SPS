import { localizeTree } from '../i18n'

// The ten worlds of the game. Pure data: the lessons arrive with each world.
export interface WorldMeta {
  n: number
  id: string
  title: string
  tagline: string
  /** CSS theme, .theme-<id> in styles.css */
  theme: string
  /** What appears on the machine in this world */
  machine: string
  /** open from the very start */
  open?: boolean
  /** unlocks after this world instead of the previous number */
  after?: string
}

export const WORLDS: WorldMeta[] = [
  { n: 1, id: 'w1', title: 'Основы', tagline: 'Входы, выходы, биты и цикл SPS. Кнопка включает лампу', theme: 'schaltschrank', machine: 'Taster und Lampe' },
  { n: 2, id: 'w2', title: 'Band', tagline: 'Пуск, стоп, самоподхват и Not-Halt', theme: 'band', machine: 'Band mit Lichtschranke' },
  { n: 3, id: 'w3', title: 'Датчики и таймеры', tagline: 'TON, TOF, TP и Lichtschranke', theme: 'sensor', machine: 'Band mit Lichtschranken' },
  { n: 4, id: 'w4', title: 'Счётчики', tagline: 'CTU, CTD, подсчёт коробок на паллете', theme: 'zaehler', machine: 'Palettenplatz' },
  { n: 5, id: 'w5', title: 'Etikettierer', tagline: 'Пошаговые последовательности (Schrittkette)', theme: 'etikett', machine: 'Etikettierer' },
  { n: 6, id: 'w6', title: 'Kamera', tagline: 'Сигналы от Vision, сортировка коробок по размеру', theme: 'vision', machine: 'Kamera und Weiche' },
  { n: 7, id: 'w7', title: 'Roboter', tagline: 'Обмен сигналами и схемы укладки', theme: 'roboter', machine: 'Palettierroboter' },
  { n: 8, id: 'w8', title: 'Störung', tagline: 'Найти ошибку в чужой программе, пока линия стоит', theme: 'stoerung', machine: 'Линия в аварии' },
  { n: 9, id: 'w9', title: 'SCL', tagline: 'Текстовый язык: IF, CASE, FOR', theme: 'scl', machine: 'Все машины' },
  { n: 10, id: 'w10', title: 'Halle: реальный цех', tagline: 'Вся линия 270077 с нуля: Zulauf, Sorter, роботы, Transferwagen, Wickler, Stapler', theme: 'real', machine: 'Halle 270077', open: true },
  { n: 11, id: 'w11', title: 'Цех: участки', tagline: 'Упрощённая Zentrale Palettierung: участки по отдельности, потом вся линия', theme: 'halle', machine: 'Zentrale Palettierung', after: 'w9' }
]
localizeTree(WORLDS)
