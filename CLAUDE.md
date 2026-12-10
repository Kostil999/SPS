# SPS-тренажёр

PWA-игра, которая учит программировать SPS Siemens S7 в стиле TIA Portal: KOP (основной язык), затем FUP, в конце SCL. Основная платформа телефон, также ноутбук и ПК. Позже возможен перенос на React Native / Expo. Формат как у CMD-тренажёра (Kostil999/CMD): урок, потом испытания, у каждого мира свой стиль.

## Стек

Vite + React 19 + TypeScript, vite-plugin-pwa, vitest. Шрифты Golos Text (интерфейс) и JetBrains Mono (адреса, код) локально через @fontsource, чтобы работать офлайн.

## Архитектура (важно для переноса на React Native)

- `src/engine/` - CPU. Чистый TS, без DOM и React.
  - `address.ts` - адреса Siemens (`%I0.0`, `%QW2`, `%MD10`, `%DB1.DBX0.0`) и константы (`TRUE`, `T#2s`, `16#FF`).
  - `memory.ts` - области I, Q, M, DB, big endian как в S7, переполнение Int по кругу.
  - `project.ts` - что строит игрок: таблица тегов, DB со стандартным доступом, экземпляры таймеров и счётчиков, блоки.
  - `ir.ts` - общая модель программы для всех редакторов. Сеть = левая часть (`Elem`: контакты, фронты, сравнение, TON/TOF/TP, CTU/CTD, SER = И, PAR = ИЛИ) и выходы справа (`Out`: катушки, S/R, MOVE, ADD..MOD, CALL). KOP и FUP это два вида тех же сетей, SCL позже компилируется в эти же блоки. Операнды хранятся текстом и связываются при загрузке.
  - `symbols.ts` - разрешение операндов: теги, `"DB".Поле`, `"T1".Q`.
  - `scl.ts` - разбор SCL. SCL не компилируется в сети, а интерпретируется из `Block.source` тем же CPU (`plc.ts`).
  - `edit.ts` - операции редактора над сетями (вставка, ветки, удаление), без React.
  - `plc.ts` - CPU: `load` (проверка с ошибками на русском, привязанными к элементу), `start`/`stop`, `scan` (вход -> OB1 -> выход), OB100 в первом цикле, `flow` для онлайн-подсветки, диагностический буфер, контроль времени цикла и глубины вызовов.
  - Время симулированное: каждый цикл двигает часы на `cycleMs` (10-50 мс), поэтому пауза и шаг по циклу точные.
- `src/sim/` - машины (Anlage). Чистый TS. `Plant` пишет датчики и кнопки на входные клеммы перед циклом и двигается по выходам после цикла. `Simulation` склеивает CPU и машину, пауза, шаг, замедление. Каждая машина это `Line` (`line.ts`): Band по точкам пути, Lichtschranke, кнопки, лампы, источники коробок, устройства из `devices.ts` (Etikettierer, Kamera, Palettenplatz, Roboter, PalettenAuftrag). Ошибки машины (Störung) в `faults`.
- `src/content/` - чистые данные: машины (`machines.ts`, упрощённый цех в `zentrale.ts`, вся линия в `halle.ts`), миры `world1.ts`..`world11.ts`. У каждого шага урока и испытания есть `check` (сценарий Inbetriebnahme) и `solution`. `content.test.ts` проверяет, что решение проходит, а программа до шага нет.
- `src/game/` - правила игры: проверка (`check.ts`), прогресс и ранги (`progress.ts`), миры (`worlds.ts`).
- `src/ui/` - только веб-интерфейс: KOP с онлайн-подсветкой (`Kop.tsx`), сцены машин (`scenes/`), панель кнопок, клеммы I/Q. При переезде на Expo переписывается только эта папка.

Не тянуть DOM, React или браузерные API в engine, sim, content и game.

## Порядок работы

1. Каркас PWA и движок цикла SPS. Готово.
2. Миры 1-2 с анимацией ленты. Готово.
3. Редактор KOP с перетаскиванием. Готово (плюс FUP и SCL).
4. Миры 3-9. Готово.
5. Мир 11 (раньше был 10, файл `world11.ts`, id уроков остались `w10-...`, открывается после мира 9): симулятор цеха Zentrale Palettierung по схеме `docs/zentrale-palettierung-hmi.jpeg` (на фото снизу вверх: левая часть, середина, правая часть). Готово в упрощённом виде: машины `z-rechts`, `z-mitte`, `z-links`, `z-gesamt`, вид HMI (`LineDef.hmi`).
6. Halle: вторая песочница, вся линия 270077 одной машиной (`content/halle.ts`, устройства в `sim/halle.ts`: Tracking, Zelle, Transferwagen, Entstapler, Wickler, Ausgang). Номера по Safety Layout 270077_SafetyLayout_A2.1 и руководствам CSi 270077-2000 и 270077-4100. Рабочий пример на SCL в `content/halleProgramm.ts` и тот же пример в KOP в `content/halleKop.ts`, `halle.test.ts` гоняет оба по 6 минут без Störung. Экран `ui/HalleScreen.tsx` (маршрут `#/halle`).
7. TIA Portal: `ui/TiaScreen.tsx` (маршрут `#/tia`), Portalansicht и Projektansicht для проекта Halle: дерево проекта, Übersetzen, Simulation (PLCSIM), Laden in Gerät, Online, Beobachten, Beobachtungstabelle, Gerätekonfiguration, HMI-Bild. Программа общая с песочницей Halle (ключи `halle:KOP`, `halle:SCL`). Сами PDF-руководства в репозиторий не кладём.
8. Мир 10 "Halle: реальный цех" (`world10.ts`, уроки `r10-...`): весь цех с нуля на машине `halle`, открыт с самого начала (`WorldMeta.open`). От первой лампы и Selbsthaltung до Pusher, Entstapler, Schrittkette Transferwagen, Wickler, Logopak, Lift и всей линии в SCL.

## Правила уроков

Задание спрашивает ровно то, что объяснено в тексте урока. Сложное объясняется подробнее, включая где и как ставить блок. В тексте урока только шаблон или пример на других данных, никогда не готовый ответ.

## Тексты

Все тексты для пользователя на русском. Оборудование и термины как на работе, по-немецки: Band, Lichtschranke, Etikettierer, Palettierer, Störung, Quittieren, Not-Halt. Без длинных тире, без кавычек-ёлочек, без штампов.

## Команды

- `npm run dev` - локальный сервер
- `npm test` - тесты движка и примеров
- `npm run build` - проверка типов и сборка в dist
- Деплой: push в main, GitHub Actions публикует на GitHub Pages (`.github/workflows/deploy.yml`).
