import { COIL, CTU, NC, NO, P, PAR, RESET, SER, SET, rung } from '../engine'
import { Kamera } from '../sim/devices'
import { type Ctx, expect, fn, hold, isOff, isOn, off, on, tap, until, wait } from '../game/check'
import type { World } from './types'

const M = 'kamera'
const selfHold = rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('M1_Band')], 'Band: самоподхват')
const cam = (c: Ctx) => c.line.devices.find(d => d instanceof Kamera) as Kamera
const tags = [
  { name: 'Flanke_B2', type: 'Bool' as const, address: '%M3.0', comment: 'Hilfsmerker фронта B2' },
  { name: 'Ist_gross', type: 'Bool' as const, address: '%M3.1', comment: 'Результат: коробка большая' },
  { name: 'Ist_NIO', type: 'Bool' as const, address: '%M3.2', comment: 'Результат: коробка NIO' }
]

/** every box that left the machine went to the right lane */
const sortedOk = (c: Ctx) => c.line.sunk.every(e =>
  e.item.nio ? e.conv === 'nio' : e.conv === (e.item.size === 'L' ? 'gross' : 'klein'))
const sorted = (n: number, ms: number, say = 'Коробки должны уезжать на свои Bahnen') => [
  until(c => c.line.sunk.length >= n || !sortedOk(c), ms, say),
  expect(sortedOk, 'Коробка ушла не на ту Bahn. Посмотри, когда переключается Weiche')
]

const trigger = [
  rung(SER(P('B2_Kamera', 'Flanke_B2')), [SET('K1_Trigger')], 'Коробка пришла: снимок'),
  rung(NO('K1_Ergebnis_gueltig'), [RESET('K1_Trigger')], 'Ergebnis есть: Trigger выкл')
]
const store = (sig: string, bit: string) => [
  rung(SER(NO('K1_Ergebnis_gueltig'), NO(sig)), [SET(bit)]),
  rung(SER(NO('K1_Ergebnis_gueltig'), NC(sig)), [RESET(bit)])
]
const weichen = [
  rung(NO('Ist_gross'), [COIL('Y2_Weiche_gross')], 'Weiche groß'),
  rung(NO('Ist_NIO'), [COIL('Y3_Ausschleusen')], 'Weiche NIO')
]
const full = [selfHold, ...trigger, ...store('K1_Gross', 'Ist_gross'), ...store('K1_NIO', 'Ist_NIO'), ...weichen]

export const world6: World = {
  id: 'w6',
  lessons: [
    {
      id: 'w6-l1',
      title: 'Handshake с камерой',
      machine: M,
      tags,
      start: [selfHold],
      steps: [
        {
          text: 'Над Band висит **Kamera**. Она сама смотрит на коробку и решает: большая или маленькая, хорошая или брак (**NIO**). Но фотографирует она только по команде от SPS.\n\nSPS и камера разговаривают сигналами по очереди, как в диалоге. На работе это называют **Handshake** (рукопожатие):\n\n1. SPS включает `K1_Trigger`: сфотографируй.\n2. Kamera фотографирует и думает 0.3 с. Пока думает, `K1_Bereit` = 0.\n3. Готово: Kamera включает `K1_Ergebnis_gueltig` (ответ готов), а сам ответ лежит на `K1_Gross` и `K1_NIO`.\n4. SPS забирает ответ и выключает `K1_Trigger`.\n5. Kamera видит, что Trigger выключен, и выключает `K1_Ergebnis_gueltig`. Можно фотографировать следующую.\n\nKamera реагирует только на **момент включения** Trigger. Если держать его включённым всё время, второго снимка не будет.'
        },
        {
          text: 'Когда фотографировать? Когда коробка доехала до камеры, то есть **в момент**, когда световой барьер B2 стал 1. Это ты уже умеешь: контакт P со своим меркером памяти.\n\nTrigger включаем катушкой S, а выключаем катушкой R, когда пришёл ответ. Так Trigger горит ровно столько, сколько нужно камере.\n\nПример с другими адресами: датчик `%I4.0`, команда `%Q4.0`, ответ `%I4.1`.',
          example: {
            networks: [
              rung(P('%I4.0', '%M9.0'), [SET('%Q4.0')], 'Пример: фронт датчика ставит команду'),
              rung(NO('%I4.1'), [RESET('%Q4.0')], 'Пример: ответ сбрасывает команду')
            ]
          },
          task: 'Фронт B2_Kamera (Hilfsmerker Flanke_B2) ставит K1_Trigger. K1_Ergebnis_gueltig сбрасывает K1_Trigger. Каждая коробка должна быть сфотографирована.',
          hint: 'Две сети. В первой контакт P: сверху B2_Kamera, снизу Flanke_B2.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(on('K1_Trigger'), 4000, 'Коробка под B2, а Trigger не включился'),
              until(off('K1_Trigger'), 800, 'После K1_Ergebnis_gueltig Trigger должен выключиться'),
              until(c => c.line.sunk.length >= 3, 15000, 'Коробки должны уезжать'),
              wait(1500),
              expect(c => cam(c).shots >= 4, 'Kamera должна снимать каждую коробку')
            ]
          },
          solution: trigger
        }
      ]
    },
    {
      id: 'w6-l2',
      title: 'Результат запомнить',
      machine: M,
      tags,
      start: [selfHold, ...trigger],
      steps: [
        {
          text: 'Kamera сказала: коробка большая. Но стрелка (Weiche) стоит дальше по ленте, коробка доедет до неё только через секунду. К этому времени ответ камеры уже пропадёт.\n\nПоэтому ответ **запоминают** в меркере в тот момент, когда `K1_Ergebnis_gueltig` = 1:\n\n- ответ готов И сигнал = 1 -> (S) меркер\n- ответ готов И сигнал = 0 (контакт с чертой) -> (R) меркер\n\nМеркер помнит ответ до следующей фотографии. Стрелку включаем уже от меркера.\n\nПример: ответ готов `%I4.1`, сигнал `%I4.2`, меркер `%M9.1`.',
          example: {
            networks: [
              rung(SER(NO('%I4.1'), NO('%I4.2')), [SET('%M9.1')], 'Пример: сигнал 1 запомнить'),
              rung(SER(NO('%I4.1'), NC('%I4.2')), [RESET('%M9.1')], 'Пример: сигнал 0 запомнить')
            ]
          },
          task: 'Запомни K1_Gross в Ist_gross. Ist_gross включает Y2_Weiche_gross. Большие коробки на Bahn groß, маленькие на Bahn klein. Брак пока не трогаем.',
          hint: 'Три сети: S Ist_gross, R Ist_gross, катушка Y2_Weiche_gross.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(c => c.line.sunk.length >= 3, 15000, 'Коробки должны уезжать'),
              expect(c => c.line.sunk.filter(e => !e.item.nio).every(e => e.conv === (e.item.size === 'L' ? 'gross' : 'klein')), 'Большая коробка должна ехать на Bahn groß, маленькая на Bahn klein')
            ]
          },
          solution: [...store('K1_Gross', 'Ist_gross'), weichen[0]]
        }
      ]
    },
    {
      id: 'w6-l3',
      title: 'Брак выкинуть',
      machine: M,
      tags,
      start: [selfHold, ...trigger, ...store('K1_Gross', 'Ist_gross'), weichen[0]],
      steps: [
        {
          text: 'Брак (мятая коробка, без наклейки) нельзя отправлять клиенту. Сразу за Band стоит вторая стрелка `Y3_Ausschleusen`: она сбрасывает коробку в сторону, в ящик для брака.\n\nДелается так же, как с размером: запомнить `K1_NIO` в меркере `Ist_NIO` и включать стрелку от меркера. Стрелка для брака стоит первой, поэтому брак уходит туда при любом размере.',
          quiz: {
            q: 'Почему результат нельзя брать прямо с K1_NIO, когда коробка подъезжает к Weiche?',
            options: ['K1_NIO работает только с меркерами', 'Сигнал гаснет или уже показывает следующую коробку, а меркер держит результат именно этой', 'Weiche не может включаться от входа', 'Так требует Kamera'],
            correct: 1,
            explain: 'Ответ камеры верен только в момент фотографии. Меркер доносит его до стрелки.'
          },
          task: 'Запомни K1_NIO в Ist_NIO и включи от него Y3_Ausschleusen. Брак должен уходить на Ausschleusung NIO.',
          hint: 'Ровно как с Ist_gross, только другой сигнал и другая Weiche.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              ...sorted(6, 25000)
            ]
          },
          solution: [...store('K1_NIO', 'Ist_NIO'), weichen[1]]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w6-c1',
      title: 'Сортировка целиком',
      machine: M,
      tags,
      text: 'Собери всю сортировку с нуля: Band с Start/Stop/Not-Halt, снимок каждой коробки, запоминание результата и обе Weichen. H2_Betrieb горит, пока Band едет. Восемь коробок подряд должны уйти на правильные Bahnen.',
      hint: 'Самоподхват Band, Handshake из двух сетей, по две сети на каждый результат и катушки Weichen.',
      par: 24,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          isOn('H2_Betrieb', 'Band едет: H2 должна гореть'),
          ...sorted(8, 30000),
          tap('S2_Stop'),
          wait(60),
          expect(c => !c.sig('M1_Band') && !c.sig('H2_Betrieb'), 'Stop: Band стоит, H2 не горит')
        ]
      },
      solution: [...full, rung(NO('M1_Band'), [COIL('H2_Betrieb')])]
    },
    {
      id: 'w6-c2',
      title: 'Статистика смены',
      machine: M,
      tags: [
        ...tags,
        { name: 'Anzahl_gross', type: 'Int', address: '%MW10', comment: 'Сколько больших' },
        { name: 'Anzahl_NIO', type: 'Int', address: '%MW12', comment: 'Сколько брака' }
      ],
      start: full,
      text: 'Сортировка уже работает. Мастер хочет статистику: сколько больших коробок прошло (Anzahl_gross) и сколько брака (Anzahl_NIO). Считай в момент ответа камеры. Quittieren S3 обнуляет оба счётчика.',
      hint: 'Счётчик CTU: на вход K1_Ergebnis_gueltig И K1_Gross, R = S3_Quittieren, CV = Anzahl_gross. Второй так же для брака.',
      par: 30,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          ...sorted(9, 30000),
          fn(c => {
            const g = c.line.sunk.filter(e => e.conv === 'gross').length
            const n = c.line.sunk.filter(e => e.conv === 'nio').length
            const ag = Number(c.read('Anzahl_gross')), an = Number(c.read('Anzahl_NIO'))
            // up to two photographed boxes are still on the way
            if (an < n || an > n + 2) return `Брака прошло ${n}, а Anzahl_NIO = ${an}`
            if (ag < g || ag > g + 2) return `Больших прошло ${g}, а Anzahl_gross = ${ag}`
            return null
          }),
          tap('S3_Quittieren'),
          expect(c => c.read('Anzahl_gross') === 0 && c.read('Anzahl_NIO') === 0, 'Quittieren обнуляет счётчики')
        ]
      },
      solution: [
        ...full,
        rung(SER(NO('K1_Ergebnis_gueltig'), NO('K1_Gross'), NC('K1_NIO'), CTU('Z_Gross', '999', 'S3_Quittieren', 'Anzahl_gross')), [], 'Zähler groß'),
        rung(SER(NO('K1_Ergebnis_gueltig'), NO('K1_NIO'), CTU('Z_NIO', '999', 'S3_Quittieren', 'Anzahl_NIO')), [], 'Zähler NIO')
      ]
    },
    {
      id: 'w6-c3',
      title: 'Ящик для брака полон',
      machine: M,
      tags: [...tags, { name: 'NIO_voll', type: 'Bool', address: '%M3.3', comment: 'Ящик NIO полон' }],
      start: full,
      text: 'Брак падает в ящик, туда помещается 2 коробки. Lichtschranke B3_NIO видит каждую коробку, которая падает в ящик. После второй: Band стоп, H1_Stoerung горит. Рабочий опустошает ящик и жмёт Quittieren S3: H1 гаснет, счёт с нуля, Band снова запускается кнопкой Start.',
      hint: 'CTU на B3_NIO с PV 2, R = S3_Quittieren. Его Q в катушку NIO_voll. НЗ NIO_voll в самоподхват Band, NIO_voll на H1.',
      par: 30,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          until(c => c.line.sunk.filter(e => e.conv === 'nio').length >= 2, 40000, 'Два брака должны упасть в ящик'),
          wait(100),
          isOn('H1_Stoerung', 'Ящик полон: H1 должна гореть'),
          hold(off('M1_Band'), 1000, 'Ящик полон: Band должен стоять'),
          tap('S1_Start'),
          hold(off('M1_Band'), 500, 'Пока не квитировали, Start не должен запускать Band'),
          tap('S3_Quittieren'),
          isOff('H1_Stoerung', 'После Quittieren H1 гаснет'),
          tap('S1_Start'),
          hold(on('M1_Band'), 500, 'После Quittieren Start запускает Band')
        ]
      },
      solution: [
        rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt'), NC('NIO_voll')), [COIL('M1_Band')]),
        ...full.slice(1),
        rung(SER(NO('B3_NIO'), CTU('Z_NIO', '2', 'S3_Quittieren')), [COIL('NIO_voll')]),
        rung(NO('NIO_voll'), [COIL('H1_Stoerung')])
      ]
    }
  ]
}
