import { COIL, CTU, NC, NO, PAR, RESET, SER, SET, TON, type Network, rung } from '../engine'
import { Etikettierer } from '../sim/devices'
import { type Ctx, expect, fn, hold, isOff, isOn, off, on, tap, until, wait } from '../game/check'
import type { World } from './types'

const M = 'etikett'
const band = on('M1_Band')
const still = off('M1_Band')
const S = ['Schritt1', 'Schritt2', 'Schritt3', 'Schritt4']
const steps = S.map((name, i) => ({ name, type: 'Bool' as const, address: `%M2.${i}`, comment: `Шаг ${i + 1}` }))
const labelled = (c: Ctx) => c.line.sunk.filter(e => e.item.label === 'ok').length
const unlabeled = (c: Ctx) => c.line.sunk.filter(e => e.item.label !== 'ok').length
const active = (c: Ctx) => S.filter(s => c.read(s)).length
const eti = (c: Ctx) => c.line.devices.find(d => d instanceof Etikettierer) as Etikettierer

const go = (from: string, cond: Network['logic'], to: string, title?: string) => rung(SER(NO(from), cond), [SET(to), RESET(from)], title)

const chainBase: Network[] = [
  rung(SER(NO('S1_Start'), NC('Schritt2'), NC('Schritt3'), NC('Schritt4')), [SET('Schritt1')], 'Start'),
  go('Schritt1', NO('B2_Etikettierplatz'), 'Schritt2', 'Коробка под Etikettierer'),
  go('Schritt2', NO('S5_Stempel_unten'), 'Schritt3', 'Stempel внизу'),
  go('Schritt3', NO('S4_Stempel_oben'), 'Schritt4', 'Stempel наверху'),
  go('Schritt4', NC('B2_Etikettierplatz'), 'Schritt1', 'Коробка ушла'),
  rung(PAR(NO('Schritt1'), NO('Schritt4')), [COIL('M1_Band')], 'Band'),
  rung(NO('Schritt2'), [COIL('Y1_Stempel_ab')], 'Stempel ab')
]
const stopNet = rung(PAR(NC('S2_Stop'), NC('S0_NotHalt')), [RESET('Schritt1'), RESET('Schritt2'), RESET('Schritt3'), RESET('Schritt4')], 'Grundstellung')

export const world5: World = {
  id: 'w5',
  lessons: [
    {
      id: 'w5-l1',
      title: 'Что такое Schrittkette',
      machine: M,
      tags: steps,
      steps: [
        {
          text: 'Над Band стоит **Etikettierer**, машина для наклеек. У неё есть штамп (Stempel). Коробка подъезжает, лента встаёт, штамп опускается и прижимает наклейку, поднимается, коробка уезжает.\n\nЗдесь всё идёт **по очереди**, как рецепт: сначала одно, потом другое. Такие задачи в SPS делают **цепочкой шагов** (Schrittkette):\n\n**Шаг** (Schritt) это что машина делает сейчас. Всегда горит ровно один шаг. Каждый шаг это свой меркер: `Schritt1` = `%M2.0` и так далее.\n\n**Переход** это условие, когда пора переходить к следующему шагу.\n\n**Действия**: моторы и клапаны включаются от шагов, а не прямо от датчиков.'
        },
        {
          text: 'Наша цепочка:\n\n**Schritt1** Band едет. Дальше, когда коробка на B2.\n**Schritt2** штамп вниз (`Y1_Stempel_ab`). Дальше, когда `S5_Stempel_unten` (штамп внизу).\n**Schritt3** штамп вверх (Y1 выключен). Дальше, когда `S4_Stempel_oben` (штамп наверху).\n**Schritt4** Band едет, коробка уезжает. Когда B2 свободен, снова Schritt1.\n\nПереход в KOP это одна сеть: **этот шаг И условие -> (S) следующий шаг и (R) этот шаг**. То есть включаем следующий и выключаем текущий.',
          example: { networks: [rung(SER(NO('%M7.0'), NO('%I7.2')), [SET('%M7.1'), RESET('%M7.0')], 'Пример: переход из шага %M7.0 в шаг %M7.1 по датчику %I7.2')] },
          quiz: {
            q: 'Почему выход Stempel включают от шага, а не прямо от датчика B2?',
            options: ['Так короче', 'Датчик B2 остаётся 1, и Stempel опускался бы снова и снова. Шаг знает, что этикетка уже есть', 'В KOP нельзя ставить датчик перед выходом', 'Это требование TIA Portal'],
            correct: 1,
            explain: 'Коробка стоит под B2 всё время, пока на неё клеят. Только шаг помнит, что машина уже сделала.'
          }
        },
        {
          text: 'Собираем начало цепочки. Start включает Schritt1. Пока Schritt1, Band едет. Коробка на B2: переходим в Schritt2. Пока Schritt2, штамп едет вниз.\n\nДействия пишем отдельными сетями в конце: Schritt1 -> M1_Band, Schritt2 -> Y1_Stempel_ab.',
          task: 'Start ставит Schritt1. Schritt1 И B2_Etikettierplatz -> (S) Schritt2, (R) Schritt1. Schritt1 -> M1_Band. Schritt2 -> Y1_Stempel_ab.',
          hint: 'Четыре сети. В сети перехода справа две катушки: S Schritt2 и R Schritt1.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              hold(band, 500, 'После Start Band должен ехать (Schritt1)'),
              until(c => c.sig('B2_Etikettierplatz'), 8000, 'Коробка не доехала до B2'),
              wait(60),
              isOff('M1_Band', 'Коробка на B2: Band должен встать'),
              isOn('Y1_Stempel_ab', 'В Schritt2 Stempel должен опускаться'),
              until(on('S5_Stempel_unten'), 1000, 'Stempel не дошёл вниз'),
              expect(c => active(c) === 1, 'Активен должен быть ровно один шаг')
            ]
          },
          solution: [
            rung(NO('S1_Start'), [SET('Schritt1')]),
            go('Schritt1', NO('B2_Etikettierplatz'), 'Schritt2'),
            rung(NO('Schritt1'), [COIL('M1_Band')]),
            rung(NO('Schritt2'), [COIL('Y1_Stempel_ab')])
          ]
        }
      ]
    },
    {
      id: 'w5-l2',
      title: 'Цепочка по кругу',
      machine: M,
      tags: steps,
      start: [
        rung(NO('S1_Start'), [SET('Schritt1')], 'Start'),
        go('Schritt1', NO('B2_Etikettierplatz'), 'Schritt2', 'Коробка под Etikettierer'),
        rung(NO('Schritt1'), [COIL('M1_Band')], 'Band'),
        rung(NO('Schritt2'), [COIL('Y1_Stempel_ab')], 'Stempel ab')
      ],
      steps: [
        {
          text: 'Допишем цепочку до конца, чтобы она ходила по кругу:\n\n**Schritt2 -> Schritt3**, когда `S5_Stempel_unten`.\n**Schritt3 -> Schritt4**, когда `S4_Stempel_oben`.\n**Schritt4 -> Schritt1**, когда B2 свободен (контакт с чертой).\n\nBand теперь едет в двух шагах: Schritt1 **ИЛИ** Schritt4. Значит одна катушка M1_Band и перед ней две ветви. Вторую катушку M1_Band ставить нельзя: помнишь, побеждает последняя сеть.',
          task: 'Добавь три перехода и сделай Band в Schritt1 ИЛИ Schritt4. Этикетки должны клеиться на каждую коробку.',
          hint: 'В сети Band поставь под Schritt1 ветвь с Schritt4.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(c => labelled(c) >= 3, 30000, 'Три коробки должны уехать с этикеткой'),
              expect(c => unlabeled(c) === 0, 'Одна из коробок уехала без этикетки'),
              expect(c => active(c) === 1, 'Активен должен быть ровно один шаг')
            ]
          },
          solution: [
            rung(NO('S1_Start'), [SET('Schritt1')]),
            go('Schritt1', NO('B2_Etikettierplatz'), 'Schritt2'),
            go('Schritt2', NO('S5_Stempel_unten'), 'Schritt3'),
            go('Schritt3', NO('S4_Stempel_oben'), 'Schritt4'),
            go('Schritt4', NC('B2_Etikettierplatz'), 'Schritt1'),
            rung(PAR(NO('Schritt1'), NO('Schritt4')), [COIL('M1_Band')]),
            rung(NO('Schritt2'), [COIL('Y1_Stempel_ab')])
          ],
          replaces: true
        }
      ]
    },
    {
      id: 'w5-l3',
      title: 'Grundstellung, Stop и Not-Halt',
      machine: M,
      tags: steps,
      start: [
        rung(NO('S1_Start'), [SET('Schritt1')], 'Start'),
        ...chainBase.slice(1)
      ],
      steps: [
        {
          text: '**Исходное положение** (Grundstellung): ни один шаг не горит, всё стоит. Туда цепочку отправляют Stop и Not-Halt: одна сеть, справа катушки R на все шаги.\n\nИ ещё защита: Start должен включать Schritt1 **только из исходного положения**. Иначе Start посреди работы зажжёт второй шаг, и машина запутается. Поэтому перед (S) Schritt1 ставим контакты с чертой всех остальных шагов: никакой другой шаг не горит.\n\nПример: Stop `%I0.7` выключает шаги `%M7.0` и `%M7.1`.',
          example: { networks: [rung(NC('%I0.7'), [RESET('%M7.0'), RESET('%M7.1')], 'Пример: Grundstellung')] },
          task: 'Stop или Not-Halt сбрасывают все четыре шага. Start ставит Schritt1 только когда Schritt2, Schritt3 и Schritt4 не активны.',
          hint: 'Сеть Grundstellung: НЗ S2_Stop ИЛИ НЗ S0_NotHalt -> R на Schritt1..4. В сети Start добавь НЗ Schritt2, Schritt3, Schritt4.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(on('Y1_Stempel_ab'), 8000, 'Коробка должна дойти до Etikettierer'),
              tap('S1_Start'),
              expect(c => active(c) === 1, 'Start во время работы включил второй шаг'),
              until(c => c.read('Schritt4') === true, 3000, 'Цепочка должна дойти до Schritt4'),
              until(c => c.read('Schritt1') === true, 3000, 'Из Schritt4 цепочка возвращается в Schritt1'),
              tap('S2_Stop'),
              expect(c => active(c) === 0, 'После Stop ни один шаг не должен быть активен'),
              hold(still, 500, 'После Stop Band стоит'),
              tap('S1_Start'),
              hold(band, 300, 'Start из Grundstellung запускает Band'),
              { do: 'press', tag: 'S0_NotHalt' },
              wait(60),
              expect(c => active(c) === 0 && !c.sig('M1_Band'), 'Not-Halt: Grundstellung, Band стоит')
            ]
          },
          solution: [stopNet, ...chainBase],
          replaces: true
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w5-c1',
      title: 'Andruckzeit',
      machine: M,
      tags: steps,
      text: 'Этикетка клеится лучше, если Stempel прижать. Собери всю цепочку с Grundstellung, но Stempel должен держаться внизу 0.5 секунды после S5_Stempel_unten и только потом подниматься.',
      hint: 'В переходе Schritt2 -> Schritt3 после S5_Stempel_unten поставь TON на 0.5 с.',
      par: 32,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          until(on('S5_Stempel_unten'), 9000, 'Stempel должен опуститься на первую коробку'),
          hold(on('Y1_Stempel_ab'), 440, 'Stempel должен оставаться внизу 0.5 с'),
          until(off('Y1_Stempel_ab'), 300, 'Через 0.5 с Stempel должен подниматься'),
          until(c => labelled(c) >= 2, 20000, 'Коробки должны уезжать с этикетками'),
          tap('S2_Stop'),
          expect(c => active(c) === 0, 'Stop: Grundstellung')
        ]
      },
      solution: [
        stopNet,
        chainBase[0],
        chainBase[1],
        go('Schritt2', SER(NO('S5_Stempel_unten'), TON('T_Andruck', 'T#500ms')), 'Schritt3'),
        ...chainBase.slice(3)
      ]
    },
    {
      id: 'w5-c2',
      title: 'Заказ на 4 коробки',
      machine: M,
      tags: [...steps, { name: 'Fertig', type: 'Bool', address: '%M2.5', comment: 'Заказ готов' }],
      text: 'Заказ: 4 коробки. Цепочка как раньше (с Grundstellung), плюс счётчик этикеток. После четвёртой этикетки коробка выезжает из-под Etikettierer, и цепочка остаётся в Grundstellung: Band стоит, H2_Betrieb гаснет. Пока заказ идёт, H2_Betrieb горит. Quittieren S3 сбрасывает счёт для нового заказа.',
      hint: 'Считай переходы в Schritt3. В переходе Schritt4 -> Schritt1 добавь условие: заказ не готов. Если готов, просто R Schritt4.',
      par: 40,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          hold(on('H2_Betrieb'), 500, 'Пока заказ идёт, H2 горит'),
          until(c => eti(c).labels >= 4 && active(c) === 0, 40000, 'После 4 этикеток цепочка должна уйти в Grundstellung'),
          hold(c => !c.sig('M1_Band') && !c.sig('H2_Betrieb'), 2000, 'Заказ готов: Band стоит, H2 погасла'),
          expect(c => eti(c).labels === 4, 'Этикеток должно быть ровно 4'),
          tap('S3_Quittieren'),
          tap('S1_Start'),
          hold(band, 400, 'После Quittieren и Start новый заказ')
        ]
      },
      solution: [
        stopNet,
        rung(SER(NO('S1_Start'), NC('Schritt2'), NC('Schritt3'), NC('Schritt4'), NC('Fertig')), [SET('Schritt1')]),
        chainBase[1],
        rung(SER(NO('Schritt2'), NO('S5_Stempel_unten')), [SET('Schritt3'), RESET('Schritt2')]),
        rung(SER(NO('Schritt3'), CTU('Z_Auftrag', '4', 'S3_Quittieren')), [COIL('Fertig')]),
        go('Schritt3', NO('S4_Stempel_oben'), 'Schritt4'),
        rung(SER(NO('Schritt4'), NC('B2_Etikettierplatz'), NC('Fertig')), [SET('Schritt1')]),
        rung(SER(NO('Schritt4'), NC('B2_Etikettierplatz')), [RESET('Schritt4')]),
        rung(PAR(NO('Schritt1'), NO('Schritt4')), [COIL('M1_Band')]),
        rung(NO('Schritt2'), [COIL('Y1_Stempel_ab')]),
        rung(PAR(NO('Schritt1'), NO('Schritt2'), NO('Schritt3'), NO('Schritt4')), [COIL('H2_Betrieb')])
      ]
    },
    {
      id: 'w5-c3',
      title: 'Контроль Stempel',
      machine: M,
      tags: [...steps, { name: 'Stoerung', type: 'Bool', address: '%M2.6', comment: 'Störung Stempel' }],
      text: 'Цилиндр может застрять (нет сжатого воздуха). Собери цепочку с Grundstellung и добавь контроль: если в Schritt2 Stempel не дошёл до S5_Stempel_unten за 2 секунды, ставится Stoerung, горит H1, цепочка уходит в Grundstellung. Quittieren S3 сбрасывает Störung.',
      hint: 'Schritt2 -> TON 2 с -> (S) Stoerung. Stoerung сбрасывает шаги так же, как Stop.',
      par: 38,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          until(c => labelled(c) >= 1, 15000, 'Сначала цепочка должна нормально клеить'),
          fn(c => { eti(c).stuck = true; return null }),
          until(on('Y1_Stempel_ab'), 8000, 'Следующая коробка должна дойти до Etikettierer'),
          hold(off('H1_Stoerung'), 1700, 'Störung раньше 2 секунд'),
          until(on('H1_Stoerung'), 600, 'Stempel застрял на 2 с, H1 должна гореть'),
          wait(60),
          expect(c => active(c) === 0 && !c.sig('Y1_Stempel_ab'), 'При Störung цепочка в Grundstellung, Stempel вверх'),
          fn(c => { eti(c).stuck = false; return null }),
          tap('S3_Quittieren'),
          isOff('H1_Stoerung', 'Quittieren сбрасывает Störung')
        ]
      },
      solution: [
        rung(PAR(NC('S2_Stop'), NC('S0_NotHalt'), NO('Stoerung')), [RESET('Schritt1'), RESET('Schritt2'), RESET('Schritt3'), RESET('Schritt4')]),
        rung(SER(NO('Schritt2'), TON('T_Kontrolle', 'T#2s')), [SET('Stoerung')]),
        rung(NO('S3_Quittieren'), [RESET('Stoerung')]),
        rung(NO('Stoerung'), [COIL('H1_Stoerung')]),
        ...chainBase
      ]
    }
  ]
}
