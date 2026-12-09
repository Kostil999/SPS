import { COIL, N, NC, NO, PAR, RESET, SER, SET, TOF, TON, TP, rung } from '../engine'
import { type Ctx, fn, hold, isOff, off, on, press, release, tap, until, wait } from '../game/check'
import type { World } from './types'

const M = 'band2'
const band = on('M1_Band')
const still = off('M1_Band')

/** counts on/off changes of a signal over a time window */
const blinks = (tag: string, ms: number, min: number, say: string) =>
  fn((c: Ctx) => {
    let changes = 0
    let last = c.sig(tag)
    let onTime = 0
    for (let t = 0; t < ms; t += c.plc.cycleMs) {
      c.plc.scan()
      c.line.step(c.plc, c.plc.cycleMs)
      c.line.writeInputs(c.plc)
      const v = c.sig(tag)
      if (v) onTime += c.plc.cycleMs
      if (v !== last) { changes++; last = v }
    }
    if (changes < min) return say
    if (onTime < ms * 0.3 || onTime > ms * 0.7) return `${tag} должна гореть примерно половину времени`
    return null
  })

export const world3: World = {
  id: 'w3',
  lessons: [
    {
      id: 'w3-l1',
      title: 'TON: задержка включения',
      machine: M,
      steps: [
        {
          text: 'На этом Band две Lichtschranke: **B1** в начале и **B2** в конце, и есть **Hupe H3** (сигнальный гудок). Коробки сами приходят на начало ленты.\n\nВремя в SPS считают **таймеры**. Самый частый **TON** (Einschaltverzögerung, задержка включения):\n\n**IN** вход: пока на нём ток, таймер считает.\n**PT** уставка: сколько считать, например `T#2s`.\n**Q** выход: становится 1, когда IN держится дольше PT.\n**ET** сколько уже насчитано.\n\nЕсли IN пропал раньше, таймер сбрасывается в 0.',
          quiz: {
            q: 'TON с PT = T#3s. IN был 1 ровно 2 секунды, потом 0. Что на Q?',
            options: ['Q = 1 на 1 секунду', 'Q так и не стал 1', 'Q = 1 навсегда', 'Q мигает'],
            correct: 1,
            explain: 'TON включает Q только если IN продержался всё время PT. 2 секунды меньше 3, таймер сбросился.'
          }
        },
        {
          text: 'В KOP таймер это **блок**, который стоит прямо в ступени: ток слева входит в IN, Q выходит справа дальше к катушке. У каждого таймера свой **экземпляр** (в TIA это блок данных IEC_TIMER) с именем, например `T1`. Имя ставится само, его можно поменять.\n\nТам же видно `"T1".ET` и `"T1".Q`: их можно использовать как контакты в других сетях.\n\nПример: вентилятор `%Q2.0` включается, если кнопку `%I1.0` держат дольше 5 секунд.\n\n**Как поставить:** перетащи TON из панели в ступень после контакта, нажми на него и впиши PT.',
          example: { networks: [rung(SER(NO('%I1.0'), TON('T_Luefter', 'T#5s')), [COIL('%Q2.0')], 'Пример: задержка 5 с')] },
          task: 'Band едет, только если держать Start S1 дольше 2 секунд. Отпустил, Band встал.',
          hint: 'S1_Start, потом TON с PT = T#2s, потом катушка M1_Band.',
          check: {
            machine: M,
            steps: [
              press('S1_Start'),
              hold(still, 1800, 'Band поехал раньше чем через 2 секунды'),
              until(band, 400, 'Прошло 2 секунды, а Band не поехал'),
              release('S1_Start'),
              isOff('M1_Band', 'Отпустил Start, а Band едет')
            ]
          },
          solution: [rung(SER(NO('S1_Start'), TON('T1', 'T#2s')), [COIL('M1_Band')])]
        }
      ]
    },
    {
      id: 'w3-l2',
      title: 'Anlaufwarnung',
      machine: M,
      tags: [{ name: 'Anlauf', type: 'Bool', address: '%M0.1', comment: 'Идёт предупреждение о пуске' }],
      steps: [
        {
          text: 'Перед пуском длинной ленты люди должны отойти. Поэтому сначала звучит **Anlaufwarnung** (предупреждение), и только потом лента едет.\n\nСобираем так:\n\n**1.** Start ставит меркер `Anlauf` (S).\n**2.** Пока `Anlauf`, гудит Hupe H3.\n**3.** TON считает от `Anlauf`. Когда Q: ставим M1_Band (S) и сбрасываем `Anlauf` (R). Несколько катушек в конце одной ступени все получают один и тот же ток.\n**4.** Stop (контакт НЗ, он же Öffner) сбрасывает и Band, и Anlauf.\n\nПример: насос `%Q5.0` включается через 3 с после звонка `%Q5.1`.',
          example: {
            networks: [
              rung(NO('%I4.0'), [SET('%M9.0')], 'Пример: начать предупреждение'),
              rung(NO('%M9.0'), [COIL('%Q5.1')], 'Пример: звонок'),
              rung(SER(NO('%M9.0'), TON('T_Warn', 'T#3s')), [SET('%Q5.0'), RESET('%M9.0')], 'Пример: по таймеру пуск')
            ]
          },
          task: 'Start: H3 гудит 2 секунды, потом Band едет, а H3 замолкает. Stop останавливает Band.',
          hint: 'Четыре сети по шагам 1-4. В сети 3 TON(T#2s), а справа две катушки: (S) M1_Band и (R) Anlauf.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              hold(c => c.sig('H3_Hupe') && !c.sig('M1_Band'), 1600, 'Сразу после Start должна гудеть Hupe, а Band ещё стоять'),
              until(c => c.sig('M1_Band') && !c.sig('H3_Hupe'), 700, 'Через 2 с Band должен поехать, а Hupe замолчать'),
              hold(band, 1000, 'Band должен ехать и дальше'),
              tap('S2_Stop'),
              hold(c => !c.sig('M1_Band') && !c.sig('H3_Hupe'), 500, 'После Stop всё должно стоять')
            ]
          },
          solution: [
            rung(NO('S1_Start'), [SET('Anlauf')]),
            rung(NO('Anlauf'), [COIL('H3_Hupe')]),
            rung(SER(NO('Anlauf'), TON('T1', 'T#2s')), [SET('M1_Band'), RESET('Anlauf')]),
            rung(NC('S2_Stop'), [RESET('M1_Band'), RESET('Anlauf')])
          ]
        }
      ]
    },
    {
      id: 'w3-l3',
      title: 'TOF: задержка выключения',
      machine: M,
      steps: [
        {
          text: '**TOF** (Ausschaltverzögerung) работает наоборот:\n\nКогда на IN появился ток, Q сразу 1. Когда ток пропал, Q держится ещё PT и только потом падает.\n\nЭто **Nachlauf** (выбег): лента едет ещё немного после того, как последний датчик освободился, чтобы коробка доехала до конца.\n\nПример: вытяжка `%Q6.0` работает, пока горит свет `%I6.0`, и ещё 30 секунд после.',
          example: { networks: [rung(SER(NO('%I6.0'), TOF('T_Abluft', 'T#30s')), [COIL('%Q6.0')], 'Пример: выбег 30 с')] },
          task: 'Автоматика: Band едет, пока коробка стоит на B1, и ещё 4 секунды после того, как B1 освободился.',
          hint: 'B1_Anfang, TOF с PT = T#4s, катушка M1_Band.',
          check: {
            machine: M,
            steps: [
              isOff('M1_Band', 'Коробки ещё нет, а Band едет'),
              until(c => c.sig('B1_Anfang'), 3000, 'Коробка не появилась на B1'),
              until(band, 200, 'Коробка на B1, Band должен поехать'),
              until(c => !c.sig('B1_Anfang'), 2000, 'Коробка не ушла с B1'),
              hold(band, 3700, 'После B1 Band должен ехать ещё 4 секунды'),
              until(still, 600, 'Через 4 секунды после B1 Band должен встать'),
              fn(c => (c.line.sunk.length >= 1 ? null : 'Коробка должна была доехать до конца'))
            ]
          },
          solution: [rung(SER(NO('B1_Anfang'), TOF('T1', 'T#4s')), [COIL('M1_Band')])]
        }
      ]
    },
    {
      id: 'w3-l4',
      title: 'TP: импульс',
      machine: M,
      steps: [
        {
          text: '**TP** (Impuls) даёт на Q импульс ровно длиной PT, как только на IN появился ток. Сколько бы ни держали IN, импульс не станет длиннее. Отпустить раньше тоже не сократит его.\n\nПример: клапан `%Q7.0` открывается ровно на 0.5 с по каждому нажатию `%I7.0`.',
          example: { networks: [rung(SER(NO('%I7.0'), TP('T_Ventil', 'T#500ms')), [COIL('%Q7.0')], 'Пример: импульс 0.5 с')] },
          task: 'Каждое нажатие Quittieren S3 даёт гудок H3 ровно 1 секунду, как бы долго ни держали кнопку.',
          hint: 'S3_Quittieren, TP с PT = T#1s, катушка H3_Hupe.',
          check: {
            machine: M,
            steps: [
              tap('S3_Quittieren'),
              hold(on('H3_Hupe'), 600, 'После короткого нажатия H3 должна гудеть 1 секунду'),
              wait(500),
              isOff('H3_Hupe', 'Через секунду H3 должна замолчать'),
              press('S3_Quittieren'),
              hold(on('H3_Hupe'), 850, 'Нажали S3, H3 должна гудеть'),
              wait(400),
              isOff('H3_Hupe', 'Кнопку держат, но импульс должен быть только 1 секунду'),
              release('S3_Quittieren')
            ]
          },
          solution: [rung(SER(NO('S3_Quittieren'), TP('T1', 'T#1s')), [COIL('H3_Hupe')])]
        }
      ]
    },
    {
      id: 'w3-l5',
      title: 'Мигалка из двух таймеров',
      machine: M,
      steps: [
        {
          text: 'Лампа Störung обычно **мигает**, чтобы её заметили. Мигалку собирают из двух TON, которые запускают друг друга по кругу:\n\n**Сеть A:** НЕ `"T_Aus".Q` -> TON `T_Ein` (0.5 с).\n**Сеть B:** `"T_Ein".Q` -> TON `T_Aus` (0.5 с).\n\nT_Ein досчитал, его Q запускает T_Aus. Через 0.5 с T_Aus.Q разрывает сеть A, T_Ein сбрасывается, следом и T_Aus. И всё по новой. `"T_Ein".Q` получается 0.5 с выключен, 0.5 с включён.\n\nВ KOP у таймера должна быть катушка справа. Если выход не нужен, пиши в любой свободный меркер, например `%M20.0`.',
          example: {
            networks: [
              rung(SER(NC('"Takt_B".Q'), TON('Takt_A', 'T#1s')), [COIL('%M30.0')], 'Пример: такт 1 с'),
              rung(SER(NO('"Takt_A".Q'), TON('Takt_B', 'T#1s')), [COIL('%M30.1')], 'Пример: второй таймер'),
              rung(SER(NO('%I8.0'), NO('"Takt_A".Q')), [COIL('%Q8.0')], 'Пример: лампа мигает, пока есть %I8.0')
            ]
          },
          task: 'Пока нажат Not-Halt, лампа H1 Störung мигает: 0.5 с горит, 0.5 с нет. Без Not-Halt H1 не горит.',
          hint: 'Два TON по 0.5 с как в примере, и третья сеть: НЗ S0_NotHalt И Q первого таймера -> H1_Stoerung.',
          check: {
            machine: M,
            steps: [
              wait(1000),
              isOff('H1_Stoerung', 'Not-Halt не нажат, а H1 горит'),
              press('S0_NotHalt'),
              blinks('H1_Stoerung', 3000, 4, 'Not-Halt нажат, а H1 не мигает'),
              release('S0_NotHalt'),
              wait(100),
              isOff('H1_Stoerung', 'Not-Halt отпущен, а H1 горит')
            ]
          },
          solution: [
            rung(SER(NC('"T_Aus".Q'), TON('T_Ein', 'T#500ms')), [COIL('%M20.0')]),
            rung(SER(NO('"T_Ein".Q'), TON('T_Aus', 'T#500ms')), [COIL('%M20.1')]),
            rung(SER(NC('S0_NotHalt'), NO('"T_Ein".Q')), [COIL('H1_Stoerung')])
          ]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w3-c1',
      title: 'Band по коробке',
      machine: M,
      tags: [
        { name: 'Lauf', type: 'Bool', address: '%M0.1', comment: 'Коробка в пути' },
        { name: 'Flanke_B2', type: 'Bool', address: '%M0.2', comment: 'Память фронта B2' }
      ],
      text: 'Автоматика: коробка на B1 запускает Band. Band едет, пока коробка не проедет B2 в конце, и ещё 2 секунды после этого. Потом стоит до следующей коробки.',
      hint: 'B1 ставит Lauf. Фронт N на B2 (коробка ушла) сбрасывает Lauf. TOF от Lauf держит Band ещё 2 с.',
      par: 7,
      check: {
        machine: M,
        steps: [
          until(c => c.sig('B1_Anfang'), 3000, 'Коробка не пришла'),
          until(band, 200, 'Коробка на B1, а Band стоит'),
          until(c => c.sig('B2_Ende'), 5000, 'Коробка не доехала до B2. Band встал раньше?'),
          until(c => !c.sig('B2_Ende'), 2000, 'Коробка застряла на B2'),
          hold(band, 1800, 'После B2 Band должен ехать ещё 2 секунды'),
          until(still, 500, 'Через 2 с после B2 Band должен встать'),
          hold(still, 1000, 'Band должен ждать следующую коробку'),
          until(band, 4000, 'Следующая коробка должна снова запустить Band')
        ]
      },
      solution: [
        rung(NO('B1_Anfang'), [SET('Lauf')]),
        rung(N('B2_Ende', 'Flanke_B2'), [RESET('Lauf')]),
        rung(SER(NO('Lauf'), TOF('T1', 'T#2s')), [COIL('M1_Band')])
      ]
    },
    {
      id: 'w3-c2',
      title: 'Двуручный пуск',
      machine: M,
      tags: [{ name: 'Zu_spaet', type: 'Bool', address: '%M0.3', comment: 'Вторая кнопка нажата слишком поздно' }],
      text: 'Используем Start S1 и Quittieren S3 как две кнопки двуручного пуска. Band запускается (и сам держится), только если обе кнопки нажаты с разницей не больше 0.5 секунды. Если вторую нажали позже, пуска нет. Stop останавливает.',
      hint: 'TON 0.5 с от S1 ИЛИ S3 пишет в Zu_spaet. Пуск: S1 И S3 И НЕ Zu_spaet.',
      par: 11,
      check: {
        machine: M,
        steps: [
          press('S1_Start'), wait(1000), press('S3_Quittieren'),
          hold(still, 500, 'Вторую кнопку нажали через секунду, Band не должен ехать'),
          release('S1_Start'), release('S3_Quittieren'), wait(200),
          press('S1_Start'), wait(200), press('S3_Quittieren'),
          until(band, 300, 'Обе кнопки нажаты почти сразу, Band должен поехать'),
          release('S1_Start'), release('S3_Quittieren'),
          hold(band, 800, 'Band должен ехать и после отпускания'),
          tap('S2_Stop'),
          isOff('M1_Band', 'Stop должен остановить Band')
        ]
      },
      solution: [
        rung(SER(PAR(NO('S1_Start'), NO('S3_Quittieren')), TON('T1', 'T#500ms')), [COIL('Zu_spaet')]),
        rung(SER(NO('S1_Start'), NO('S3_Quittieren'), NC('Zu_spaet')), [SET('M1_Band')]),
        rung(NC('S2_Stop'), [RESET('M1_Band')])
      ]
    },
    {
      id: 'w3-c3',
      title: 'Пуск с мигающей лампой',
      machine: M,
      tags: [{ name: 'Anlauf', type: 'Bool', address: '%M0.1', comment: 'Идёт предупреждение' }],
      text: 'Start: 3 секунды гудит H3 и мигает H2 Betrieb (0.5 с / 0.5 с), потом Band едет и H2 горит ровно. Stop останавливает всё.',
      par: 16,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          hold(c => c.sig('H3_Hupe') && !c.sig('M1_Band'), 900, 'Сразу после Start гудит H3, Band стоит'),
          blinks('H2_Betrieb', 1800, 2, 'Во время предупреждения H2 должна мигать'),
          until(band, 600, 'Через 3 с Band должен поехать'),
          hold(c => c.sig('H2_Betrieb') && !c.sig('H3_Hupe'), 1500, 'Band едет: H2 горит ровно, H3 молчит'),
          tap('S2_Stop'),
          hold(c => !c.sig('M1_Band') && !c.sig('H2_Betrieb'), 400, 'После Stop всё выключено')
        ]
      },
      solution: [
        rung(NO('S1_Start'), [SET('Anlauf')]),
        rung(SER(NO('Anlauf'), TON('T_Warn', 'T#3s')), [SET('M1_Band'), RESET('Anlauf')]),
        rung(NC('S2_Stop'), [RESET('M1_Band'), RESET('Anlauf')]),
        rung(NO('Anlauf'), [COIL('H3_Hupe')]),
        rung(SER(NC('"T_Aus".Q'), TON('T_Ein', 'T#500ms')), [COIL('%M20.0')]),
        rung(SER(NO('"T_Ein".Q'), TON('T_Aus', 'T#500ms')), [COIL('%M20.1')]),
        rung(PAR(SER(NO('Anlauf'), NO('"T_Ein".Q')), NO('M1_Band')), [COIL('H2_Betrieb')])
      ]
    }
  ]
}
