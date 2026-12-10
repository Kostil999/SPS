import { CMP, COIL, CTU, MATH, MOVE, NC, NO, PAR, RESET, SER, SET, rung } from '../engine'
import { Roboter } from '../sim/devices'
import { type Ctx, expect, fn, hold, isOff, isOn, off, on, tap, until, wait } from '../game/check'
import type { World } from './types'

const M = 'roboter'
const rob = (c: Ctx) => c.line.devices.find(d => d instanceof Roboter) as Roboter
const tags = [
  { name: 'Auto', type: 'Bool' as const, address: '%M4.0', comment: 'Automatik läuft' },
  { name: 'Anzahl', type: 'Int' as const, address: '%MW20', comment: 'Коробок на Palette' }
]
const auto = rung(SER(PAR(NO('S1_Start'), NO('Auto')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('Auto')], 'Automatik: самоподхват')
const band = rung(SER(NO('Auto'), NC('B3_Pickplatz')), [COIL('M1_Band')], 'Band едет, пока Pickplatz свободен')
const platz1 = rung(NO('R1_Bereit'), [MOVE('1', 'R1_Platz')], 'Platz пока всегда 1')
const startRob = (...extra: ReturnType<typeof NO>[]) =>
  rung(SER(NO('Auto'), NO('B3_Pickplatz'), NO('R1_Bereit'), ...extra), [SET('R1_Start')], 'Коробка на Pickplatz: Roboter Start')
const fertig = rung(NO('R1_Fertig'), [RESET('R1_Start')], 'Roboter fertig: Start выкл')
const zaehler = (r?: string) => rung(SER(NO('R1_Fertig'), CTU('Z_Platz', '6', r, 'Anzahl')), [], 'Сколько коробок на Palette')
const platzCalc = rung(NO('R1_Bereit'), [MATH('ADD', 'Anzahl', '1', 'R1_Platz')], 'Следующий Platz = Anzahl + 1')
const wechsel = rung(SER(CMP('>=', 'Anzahl', '6'), NO('R1_Bereit')), [COIL('Y1_Palettenwechsel')], 'Palette voll: Wechsel')
const startFull = startRob(NO('B4_Palette_da'), CMP('<', 'Anzahl', '6'))
const lagen = [auto, band, startFull, fertig, zaehler('Y1_Palettenwechsel'), platzCalc, wechsel]
const stoerung = [
  rung(NO('R1_Fehler'), [RESET('R1_Start'), COIL('H1_Stoerung')], 'Roboter Fehler'),
  rung(NO('S3_Quittieren'), [COIL('R1_Quittieren')], 'Quittieren an den Roboter')
]
const noError = (c: Ctx) => rob(c).phase !== 'error'

export const world7: World = {
  id: 'w7',
  lessons: [
    {
      id: 'w7-l1',
      title: 'Roboter: Start и Fertig',
      machine: M,
      tags,
      start: [auto, band, platz1],
      steps: [
        {
          text: 'В конце Band стоит **Palettierroboter**, робот-укладчик. Он берёт коробку с места забора (Pickplatz) и кладёт на Palette. Как двигать рукой, робот знает сам. SPS говорит ему только **когда** и **куда**.\n\nРазговор с роботом идёт по очереди, как с камерой:\n\n1. Робот свободен: `R1_Bereit` = 1.\n2. SPS пишет номер места в `R1_Platz` (число) и включает `R1_Start`.\n3. Робот берёт коробку, кладёт и возвращается. Тогда `R1_Fertig` = 1: готово.\n4. SPS выключает `R1_Start`. Робот снова свободен.\n\nРобот стартует в **момент включения** `R1_Start`. Band уже стоит, пока на B3 есть коробка, иначе робот опускался бы на едущую ленту.'
        },
        {
          text: 'Когда давать Start? Когда всё сошлось: автоматика включена, коробка на месте (`B3_Pickplatz`), робот свободен (`R1_Bereit`). Это ряд обычных контактов друг за другом, справа катушка S.\n\nВыключает Start ответ робота `R1_Fertig` (катушка R). Это тот же разговор, что с камерой, только условий больше.\n\nМесто на Palette пока всегда 1. Поэтому сегодня робот положит одну коробку.',
          example: {
            networks: [
              rung(SER(NO('%M8.0'), NO('%I5.0'), NO('%I5.1')), [SET('%Q5.0')], 'Пример: три условия ставят команду'),
              rung(NO('%I5.2'), [RESET('%Q5.0')], 'Пример: ответ сбрасывает команду')
            ]
          },
          task: 'Auto И B3_Pickplatz И R1_Bereit -> (S) R1_Start. R1_Fertig -> (R) R1_Start. Робот должен положить первую коробку.',
          hint: 'Две сети. В первой три НО-контакта подряд.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(on('R1_Start'), 6000, 'Коробка на Pickplatz, а R1_Start не включился'),
              until(c => rob(c).placed >= 1, 4000, 'Робот должен положить коробку'),
              until(off('R1_Start'), 1000, 'После R1_Fertig Start должен выключиться')
            ]
          },
          solution: [startRob(), fertig]
        }
      ]
    },
    {
      id: 'w7-l2',
      title: 'Lagenbild: куда класть',
      machine: M,
      tags,
      start: [auto, band, platz1, startRob(), fertig],
      steps: [
        {
          text: 'На Palette 6 мест: 3 в ряд, 2 ряда. Схема, куда что класть, называется **Lagenbild**. Места пронумерованы 1..6. Если дать роботу занятое место, он встанет с ошибкой.\n\nНомер места считаем просто: **сколько уже лежит + 1**.\n\n- Счётчик CTU считает ответы `R1_Fertig`, счёт пишет в `Anzahl` (поле CV).\n- **ADD** складывает `Anzahl` + 1 и пишет ответ в `R1_Platz`. ADD ставится справа, как катушка, и считает, пока к нему идёт ток.\n\nПример ADD: `%MW40` + 10 -> `%MW42`.',
          example: { networks: [rung(NO('%M8.1'), [MATH('ADD', '%MW40', '10', '%MW42')], 'Пример: сложение')] },
          task: 'Удали сеть с MOVE 1. Сделай CTU Z_Platz на R1_Fertig с CV = Anzahl (PV 6). Пока R1_Bereit: ADD Anzahl + 1 -> R1_Platz. Робот должен положить 4 коробки на разные места.',
          hint: 'У CTU можно не ставить катушку после блока. ADD бери в палитре, справа в сети.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(c => rob(c).placed >= 4, 20000, 'Робот должен положить 4 коробки на разные места'),
              expect(c => rob(c).filled === 4, 'Коробки должны лежать на 4 разных местах')
            ]
          },
          solution: [auto, band, startRob(), fertig, zaehler(), platzCalc],
          replaces: true
        }
      ]
    },
    {
      id: 'w7-l3',
      title: 'Palettenwechsel',
      machine: M,
      tags,
      start: [auto, band, startRob(), fertig, zaehler(), platzCalc],
      steps: [
        {
          text: 'После шестой коробки Palette полная. Её надо увезти: команда `Y1_Palettenwechsel`, потом 2 секунды Palette нет (`B4_Palette_da` = 0), потом приезжает новая.\n\nТри правила:\n\n1. Менять Palette только когда робот стоит (`R1_Bereit`), иначе он врежется.\n2. Смена Palette обнуляет счёт: в поле R счётчика напиши `Y1_Palettenwechsel`.\n3. Робот не стартует, пока Palette нет или она полная. В сеть Start добавь `B4_Palette_da` и сравнение `Anzahl < 6`.\n\nСравнение (CMP) стоит как контакт: пропускает ток, если условие верно.',
          example: { networks: [rung(SER(CMP('>=', '%MW40', '10'), NO('%I5.3')), [COIL('%Q5.3')], 'Пример: сравнение И условие')] },
          task: 'Anzahl >= 6 И R1_Bereit -> Y1_Palettenwechsel. Y1_Palettenwechsel на вход R счётчика. В Start добавь B4_Palette_da и Anzahl < 6. Робот должен заполнить Palette, сменить её и продолжить.',
          hint: 'В сети Start после R1_Bereit добавь НО B4_Palette_da и CMP <. У CTU есть вход R.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(c => rob(c).pallets >= 1 || !noError(c), 30000, 'После 6 коробок Palette должна смениться'),
              until(c => rob(c).placed >= 8 || !noError(c), 12000, 'На новую Palette робот должен класть дальше'),
              expect(c => rob(c).filled === 2, 'На новой Palette должно лежать 2 коробки на местах 1 и 2')
            ]
          },
          solution: lagen,
          replaces: true
        }
      ]
    },
    {
      id: 'w7-l4',
      title: 'Fehler и Quittieren',
      machine: M,
      tags,
      start: lagen,
      steps: [
        {
          text: 'Робот может уронить коробку (присоска не удержала). Тогда он встаёт: `R1_Fehler` = 1, и ждёт, пока человек посмотрит и **подтвердит** ошибку.\n\nЧто делает SPS:\n\n1. `R1_Fehler` зажигает `H1_Stoerung`.\n2. `R1_Fehler` выключает `R1_Start`. Иначе Start так и останется включённым, нового момента включения не будет, и робот не тронется.\n3. Кнопка `S3_Quittieren` передаёт подтверждение роботу: `R1_Quittieren`.\n\nКоробка потерялась, счётчик её не посчитал, поэтому следующую робот положит на то же место.',
          task: 'R1_Fehler -> H1_Stoerung и (R) R1_Start. S3_Quittieren -> R1_Quittieren. После Quittieren робот работает дальше.',
          hint: 'В одной сети справа могут стоять две катушки: обычная и R.',
          check: {
            machine: M,
            allowFaults: true,
            steps: [
              tap('S1_Start'),
              until(c => rob(c).placed >= 2, 10000, 'Робот должен начать работу'),
              until(c => rob(c).phase === 'toPlace', 4000, 'Робот должен взять коробку'),
              fn(c => { rob(c).injectError(c.line); return null }),
              wait(100),
              isOn('H1_Stoerung', 'Робот в Fehler: H1 должна гореть'),
              isOff('R1_Start', 'При Fehler R1_Start должен сброситься'),
              tap('S3_Quittieren'),
              isOff('H1_Stoerung', 'После Quittieren H1 гаснет'),
              until(c => rob(c).placed >= 4, 10000, 'После Quittieren робот должен работать дальше'),
              expect(c => rob(c).phase !== 'error', 'Робот снова встал с ошибкой')
            ]
          },
          solution: stoerung
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w7-c1',
      title: 'Ячейка целиком',
      machine: M,
      tags,
      text: 'Собери ячейку робота с нуля: Auto с Start/Stop/Not-Halt, Band до Pickplatz, Handshake со Start и Fertig, Lagenbild через счётчик и ADD, Palettenwechsel, Fehler и Quittieren. H2_Betrieb горит, пока Auto. Две полные Palette без единой Störung.',
      hint: 'Возьми по порядку всё из уроков мира. H2_Betrieb это просто катушка от Auto.',
      par: 40,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          isOn('H2_Betrieb', 'Auto: H2 должна гореть'),
          until(c => rob(c).pallets >= 2, 60000, 'Две Palette должны уехать полными'),
          tap('S2_Stop'),
          wait(60),
          expect(c => !c.sig('M1_Band') && !c.sig('H2_Betrieb'), 'Stop: Band стоит, H2 не горит')
        ]
      },
      solution: [...lagen, ...stoerung, rung(NO('Auto'), [COIL('H2_Betrieb')])]
    },
    {
      id: 'w7-c2',
      title: 'Конец смены',
      machine: M,
      tags: [...tags, { name: 'Paletten', type: 'Int', address: '%MW22', comment: 'Сколько Palette за смену' }],
      start: [...lagen, ...stoerung],
      text: 'Заказ на смену: 2 Palette. Считай уехавшие Palette в Paletten (по фронту Y1_Palettenwechsel). Когда уехала вторая, Auto выключается сам: Band встаёт, робот больше не стартует. Quittieren S3 обнуляет счёт Palette.',
      hint: 'CTU Z_Paletten на Y1_Palettenwechsel, CV = Paletten, R = S3_Quittieren. Его Q через НЗ-контакт в самоподхват Auto.',
      par: 36,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          until(c => rob(c).pallets >= 2, 60000, 'Две Palette должны уехать'),
          wait(100),
          expect(c => c.read('Paletten') === 2, 'Paletten должен быть 2'),
          hold(c => !c.sig('M1_Band') && !c.sig('R1_Start'), 3000, 'После второй Palette: Band стоит, робот не стартует'),
          expect(c => rob(c).placed === 12, 'Робот должен положить ровно 12 коробок'),
          tap('S3_Quittieren'),
          expect(c => c.read('Paletten') === 0, 'Quittieren обнуляет Paletten'),
          tap('S1_Start'),
          hold(c => c.read('Auto') === true, 300, 'Новая смена: Start включает Auto')
        ]
      },
      solution: [
        rung(SER(PAR(NO('S1_Start'), NO('Auto')), NO('S2_Stop'), NO('S0_NotHalt'), NC('"Z_Paletten".Q')), [COIL('Auto')]),
        ...lagen.slice(1),
        ...stoerung,
        rung(SER(NO('Y1_Palettenwechsel'), CTU('Z_Paletten', '2', 'S3_Quittieren', 'Paletten')), [], 'Palette за смену')
      ]
    },
    {
      id: 'w7-c3',
      title: 'Störung останавливает линию',
      machine: M,
      tags,
      start: lagen,
      text: 'Когда робот в Fehler, вся ячейка должна встать: Auto выключается, Band стоит, H1_Stoerung горит. Пока Fehler не квитирован, Start не запускает Auto. После Quittieren и Start ячейка продолжает ту же Palette без двойных мест.',
      hint: 'R1_Fehler: H1, (R) R1_Start. НЗ R1_Fehler в самоподхват Auto. Quittieren как в уроке.',
      par: 32,
      check: {
        machine: M,
        allowFaults: true,
        steps: [
          tap('S1_Start'),
          until(c => rob(c).placed >= 2, 10000, 'Робот должен начать работу'),
          until(c => rob(c).phase === 'toPlace', 4000, 'Робот должен взять коробку'),
          fn(c => { rob(c).injectError(c.line); return null }),
          wait(100),
          expect(c => c.sig('H1_Stoerung') && !c.read('Auto') && !c.sig('M1_Band'), 'Fehler: H1 горит, Auto выкл, Band стоит'),
          tap('S1_Start'),
          hold(c => !c.read('Auto'), 500, 'Пока Fehler не квитирован, Start не должен включать Auto'),
          tap('S3_Quittieren'),
          isOff('H1_Stoerung', 'После Quittieren H1 гаснет'),
          tap('S1_Start'),
          until(c => rob(c).pallets >= 1, 20000, 'Ячейка должна доделать Palette'),
          expect(c => rob(c).phase !== 'error', 'Робот снова встал с ошибкой')
        ]
      },
      solution: [
        rung(SER(PAR(NO('S1_Start'), NO('Auto')), NO('S2_Stop'), NO('S0_NotHalt'), NC('R1_Fehler')), [COIL('Auto')]),
        ...lagen.slice(1),
        ...stoerung
      ]
    }
  ]
}
