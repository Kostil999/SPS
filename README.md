# SPS-тренажёр

Игра, которая учит программировать SPS Siemens S7 в стиле TIA Portal: от кнопки и лампы до целой линии палетирования. Работает на телефоне как приложение (PWA, офлайн) и в браузере на ПК.

## Что есть

- **10 миров, 43 урока и 32 испытания:** Основы, Band, таймеры, счётчики, Etikettierer (Schrittkette), Kamera, Roboter, поиск ошибок в чужих программах, SCL и цех Zentrale Palettierung. Сначала урок, потом испытания со звёздами, у каждого мира свой стиль.
- **Анимация машин:** Band едет, коробки толкаются и падают, Lichtschranke загораются, Etikettierer клеит, Kamera сортирует, робот кладёт на Palette, Störung видна на машине.
- **Цех с работы:** Bereich Roboter 1-3, Bereich Roboter 4-5, подача Leerpaletten и вся линия вместе, в стиле HMI с цветами Grün, Rot, Dunkelgrün и настоящими номерами Band.
- **Редактор KOP и FUP** пальцем: перетащить или нажать блок и выбрать место, ветки, свойства, отмена. **SCL** текстом с подсветкой и онлайн-значениями.
- **Движок CPU** с настоящим циклом: входы в образ процесса, OB1, выходы. Цикл 10, 20 или 50 мс, пауза, шаг по одному циклу, замедление.
- **Адресация Siemens:** `%I`, `%Q`, `%M`, `%DB`, слова и двойные слова, таблица тегов.
- **Инструкции:** контакты НО и НЗ, фронты P и N, NOT, катушки, S и R, сравнение, MOVE, ADD..MOD, TON, TOF, TP, CTU, CTD. В SCL IF, CASE, FOR, WHILE, REPEAT, вызов таймеров и счётчиков.
- **Онлайн-режим как в TIA Portal:** ток в ступенях KOP зелёный, клеммы входов и выходов со светодиодами.
- **Мир 10 Halle:** открыт сразу, учит с нуля всему цеху 270077 на полной симуляции: 12 уроков и 5 испытаний.
- **Halle:** вторая песочница, вся Zentrale Palettierung 270077 целиком: Zulauf и Scanner, два Sorter с 9 Pusher, 6 роботов LINEx, Transferwagen 5111, 4 Entstapler, Wickler 7100/7200, Drehtische, Logopak, Lift 5302, зона G1 со Stapler. Есть рабочий пример программы на SCL.
- **TIA Portal:** цех Halle в симуляции TIA Portal: Portalansicht, Projektansicht с деревом проекта, Übersetzen, Simulation (PLCSIM), Laden in Gerät, Online verbinden, Beobachten, Beobachtungstabelle, Gerätekonfiguration и HMI-Bild.
- **Прогресс на устройстве**, ранги, серия дней, ежедневная миссия на 10-15 минут, песочница со всеми машинами.

## Разработка

```
npm install
npm run dev
npm test
npm run build
```

Структура и правила: [CLAUDE.md](CLAUDE.md).
