import { CMP, COIL, CTU, N, NC, NO, P, PAR, RESET, SER, SET, rung, type Elem, type Network } from '../engine'
import { PalettenAuftrag } from '../sim/devices'
import { type CheckStep, type Ctx, expect, fn, hold, isOff, isOn, on, press, release, tap, until, wait } from '../game/check'
import type { World } from './types'

const R = 'z-rechts'
const taken = (c: Ctx, lane: string) => c.line.sunk.filter(e => e.conv === lane).length
const inLane = (c: Ctx, lane: string) => (c.line.items.get(lane) ?? []).length + taken(c, lane)
const auftrag = (c: Ctx) => c.line.devices.find(d => d instanceof PalettenAuftrag) as PalettenAuftrag
const autoTag = { name: 'Auto', type: 'Bool' as const, address: '%M10.0', comment: 'Automatik Bereich' }

const auto = rung(SER(PAR(NO('S1_Start'), NO('Auto')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('Auto')], 'Automatik')
const haupt = rung(NO('Auto'), [COIL('M_Hauptband')], 'Hauptband 2121-2141')
const lane = (num: string) => rung(NO('Auto'), [COIL(`M_${num}`)], `Staustrecke ${num}`)
const weiche = (num: string, ...extra: Elem[]) => rung(SER(NO('Auto'), NC(`B${num.slice(0, 2)}_Voll`), ...extra), [COIL(`Y_Weiche_${num}`)], `Weiche ${num}`)
const LANES = ['4112', '4212', '4312']
const verteilung: Network[] = [auto, haupt, ...LANES.map(lane), ...LANES.map(n => weiche(n))]
const gesperrt: Network[] = [auto, haupt, ...LANES.map(lane), ...LANES.map((n, i) => weiche(n, NC(`S${i + 4}_R${i + 1}_gesperrt`)))]

/** boxes in lane 4112 when the robot was locked (used inside one check run) */
let mark = 0
const noJam = (ms: number, say: string): CheckStep => hold(c => c.line.faults.length === 0, ms, say)

// ---------- left part: empty pallets
const L = 'z-links'
const MAG = ['5011', '5021', '5031', '5041']
const palTags = [
  autoTag,
  { name: 'Freigabe', type: 'Bool' as const, address: '%M10.1', comment: 'Одна Palette разрешена' },
  { name: 'Flanke_Anf', type: 'Bool' as const, address: '%M10.2', comment: 'Hilfsmerker фронта Anforderung' },
  ...MAG.map((m, i) => ({ name: `Flanke_${m}`, type: 'Bool' as const, address: `%M10.${3 + i}`, comment: `Hilfsmerker Ausgang ${m}` }))
]
const palBase: Network[] = [
  auto,
  rung(NO('Auto'), [COIL('M_Sammelbahn')], 'Sammelbahn 5211-5302'),
  rung(SER(NO('Auto'), P('Anforderung_Palette', 'Flanke_Anf')), [SET('Freigabe')], 'Anforderung: eine Palette freigeben'),
  rung(PAR(...MAG.map(m => N(`B${m}_Ausgang`, `Flanke_${m}`)), NC('Auto')), [RESET('Freigabe')], 'Palette hat das Magazin verlassen')
]
const magazin = (i: number) => rung(SER(NO('Freigabe'), CMP('==', 'Palettentyp', String(i + 1))), [COIL(`M_${MAG[i]}`)], `Magazin ${MAG[i]}`)

export const world11: World = {
  id: 'w11',
  lessons: [
    {
      id: 'w10-l1',
      title: 'Цех: Zentrale Palettierung',
      machine: R,
      tags: [autoTag],
      steps: [
        {
          text: 'Это линия **Zentrale Palettierung** с твоей работы. На фото три экрана HMI. Справа налево по линии:\n\n**Bereich Roboter 1-3** (верхний экран). Коробки приходят по 2111, едут вниз по 2121 и вдоль 2142..2141. От основного Band вверх уходят **Staustrecken** 4112, 4212, 4312, в конце каждой свой робот.\n\n**Bereich Roboter 4-5** (средний экран). Те же коробки дальше: 2211..2231, Staustrecken 4422, 4522, 4622, в конце 2242.\n\n**Leerpaletten** (нижний экран). Магазины пустых Palette четырёх типов: IND CHEP, IND EPAL, EURO CHEP, EURO EPAL. Пустая Palette по Rollenbahn и Schiene 5111 едет к роботам.\n\nВ тренажёре линия упрощена, но номера Band те же.',
          image: { src: 'zentrale-palettierung.jpg', alt: 'Три экрана HMI линии Zentrale Palettierung' }
        },
        {
          text: 'Цвета на HMI показывают состояние каждого участка:\n\n**Grün** = gestartet, Band едет.\n**Rot** = Fehler, Störung на участке.\n**Blau** = Handbedienung, участок в ручном режиме.\n**Dunkelgrün** = gesperrt, робот или участок заблокирован.\n\nСерый в тренажёре значит: стоит без ошибки.',
          quiz: {
            q: 'Staustrecke 4212 на HMI тёмно-зелёная. Что это значит?',
            options: ['Она едет', 'Она в ручном режиме', 'Она заблокирована (gesperrt)', 'На ней Störung'],
            correct: 2,
            explain: 'Dunkelgrün = gesperrt. Роботу туда коробки не нужны.'
          }
        },
        {
          text: 'Начнём с Bereich Roboter 1-3. Сначала главное: **Automatik**. Меркер `Auto` включается кнопкой Start и держится самоподхватом, Stop и Not-Halt его сбрасывают. Всё в цеху работает только при Auto.\n\nОдин мотор `M_Hauptband` двигает весь основной Band: 2121, 2142, 2144, 2146, 2141. Пока Weichen выключены, все коробки проезжают мимо роботов дальше на 2151 к Bereich 4-5.\n\nПример: автоматика другой машины на `%M20.0` и её мотор `%Q8.0`.',
          example: {
            networks: [
              rung(SER(PAR(NO('%I8.0'), NO('%M20.0')), NO('%I8.1')), [COIL('%M20.0')], 'Пример: Automatik'),
              rung(NO('%M20.0'), [COIL('%Q8.0')], 'Пример: мотор от Automatik')
            ]
          },
          task: 'Сделай Auto с самоподхватом (Start, Stop, Not-Halt) и включи M_Hauptband от Auto. Коробки должны доезжать до 2151.',
          hint: 'Две сети. Самоподхват ты делал в мире 2, только катушка теперь меркер Auto.',
          check: {
            machine: R,
            steps: [
              tap('S1_Start'),
              until(c => taken(c, '2151') >= 2, 12000, 'Коробки должны доезжать до 2151'),
              tap('S2_Stop'),
              wait(40),
              isOff('M_Hauptband', 'Stop: Hauptband стоит')
            ]
          },
          solution: [auto, haupt]
        }
      ]
    },
    {
      id: 'w10-l2',
      title: 'Первая Staustrecke',
      machine: R,
      tags: [autoTag],
      start: [auto, haupt],
      steps: [
        {
          text: '**Staustrecke** это Rollenbahn перед роботом. Коробки на ней стоят в очереди (Stau), робот берёт их по одной с конца. Ролики не давят коробки друг на друга, поэтому очередь можно держать долго.\n\nВ Staustrecke коробку отправляет **Weiche** на основном Band: пока `Y_Weiche_4112` = 1, коробка на конце 2142 уходит вверх на 4112, иначе едет дальше на 2144.\n\nУ Staustrecke свой мотор. Если он стоит, новой коробке некуда въехать, она упирается, и основной Band встаёт с Stau.',
          task: 'Пока Auto: Weiche 4112 включена и Staustrecke 4112 едет (M_4112). Roboter 1 должен взять 2 коробки. Потом подожди подольше: скоро на Band будет Stau. Почему, разберём в следующем уроке.',
          hint: 'Две сети от контакта Auto: катушка Y_Weiche_4112 и катушка M_4112.',
          check: {
            machine: R,
            steps: [
              tap('S1_Start'),
              until(c => taken(c, '4112') >= 2, 11000, 'Roboter 1 должен взять 2 коробки')
            ]
          },
          solution: [rung(NO('Auto'), [COIL('Y_Weiche_4112')]), lane('4112')]
        }
      ]
    },
    {
      id: 'w10-l3',
      title: 'Verteilung по трём роботам',
      machine: R,
      tags: [autoTag],
      start: [auto, haupt, rung(NO('Auto'), [COIL('Y_Weiche_4112')], 'Weiche 4112'), lane('4112')],
      steps: [
        {
          text: 'Коробок приходит больше, чем успевает Roboter 1. Его Staustrecke заполняется до самого входа, следующая коробка упирается, и на основном Band **Stau**. Проверь сам: запусти программу и подожди.\n\nНа входе каждой Staustrecke стоит **Staumelder**, например `B41_Voll`. Он видит коробку на входе, значит очередь дошла до конца и места больше нет.\n\n**Verteilung**: Weiche к роботу включена, только пока его Staustrecke не полная. Полная, значит Weiche выключена, и коробка едет дальше к следующему роботу. Все полные: коробка уходит на 2151 в Bereich 4-5.\n\nПример: Weiche `%Q8.1` на другой машине, Staumelder `%I8.2`.',
          example: { networks: [rung(SER(NO('%M20.0'), NC('%I8.2')), [COIL('%Q8.1')], 'Пример: Weiche только при свободной очереди')] },
          task: 'Для всех трёх Staustrecken (4112, 4212, 4312): мотор от Auto, Weiche от Auto И НЕ Bxx_Voll. Линия должна работать 40 секунд без Stau, каждый робот берёт коробки.',
          hint: 'В сети Weiche 4112 добавь НЗ B41_Voll. Для 4212 и 4312 так же с B42_Voll и B43_Voll.',
          check: {
            machine: R,
            steps: [
              tap('S1_Start'),
              noJam(40000, 'Stau на линии'),
              expect(c => LANES.every(n => taken(c, n) >= 2), 'Каждый робот должен взять коробки')
            ]
          },
          solution: verteilung,
          replaces: true
        }
      ]
    },
    {
      id: 'w10-l4',
      title: 'Roboter gesperrt',
      machine: R,
      tags: [autoTag],
      start: verteilung,
      steps: [
        {
          text: 'Робота иногда блокируют: техник меняет Greifer или идёт очистка. На пульте для этого Schalter, например `S5_R2_gesperrt`. На HMI ячейка становится **Dunkelgrün**.\n\nЗаблокированный робот не берёт коробки. Его Staustrecke всё равно наполнится, и коробки простоят там всю блокировку. Лучше сразу направлять их к другим роботам: Weiche к заблокированному роботу должна быть выключена.\n\nПример: Weiche `%Q8.1` выключается Schalter `%I8.3`.',
          example: { networks: [rung(SER(NO('%M20.0'), NC('%I8.2'), NC('%I8.3')), [COIL('%Q8.1')], 'Пример: Weiche с блокировкой')] },
          task: 'Добавь в каждую сеть Weiche НЗ-контакт его Schalter gesperrt (S4_R1, S5_R2, S6_R3). Пока Roboter 2 заблокирован, в 4212 не должно въехать ни одной коробки.',
          hint: 'S4_R1_gesperrt в Weiche 4112, S5_R2_gesperrt в 4212, S6_R3_gesperrt в 4312.',
          check: {
            machine: R,
            steps: [
              press('S5_R2_gesperrt'),
              tap('S1_Start'),
              noJam(25000, 'Stau на линии'),
              expect(c => inLane(c, '4212') === 0, 'Roboter 2 gesperrt, а коробки всё равно едут в 4212'),
              release('S5_R2_gesperrt'),
              until(c => taken(c, '4212') >= 1, 10000, 'Блокировку сняли: Roboter 2 снова получает коробки')
            ]
          },
          solution: gesperrt,
          replaces: true
        }
      ]
    },
    {
      id: 'w10-l5',
      title: 'Leerpaletten по типу',
      machine: L,
      tags: palTags,
      steps: [
        {
          text: 'Левая часть линии подаёт роботам **пустые Palette**. В четырёх магазинах разные типы:\n\n1 = IND CHEP (5011), 2 = IND EPAL (5021), 3 = EURO CHEP (5031), 4 = EURO EPAL (5041).\n\nКогда роботу нужна Palette, приходит сигнал `Anforderung_Palette`, а в слове `Palettentyp` (%IW4, Int) номер типа. Палету надо выпустить **ровно одну** и **нужного типа**. Не тот тип или лишняя Palette: Störung.\n\nСхема:\n\n1. Фронт `Anforderung_Palette` (контакт P) ставит меркер `Freigabe`.\n2. Мотор магазина: `Freigabe` И сравнение `Palettentyp == номер` (CMP ==).\n3. Палета выехала: на выходе магазина Lichtschranke гаснет. Это **задний фронт**, контакт **N** (negative Flanke). Он сбрасывает `Freigabe`, и магазин встаёт.\n\nКонтакт N работает как P, только даёт ток в момент, когда сигнал пропал. Свой Hilfsmerker у каждого контакта.',
          example: {
            networks: [
              rung(P('%I9.0', '%M30.0'), [SET('%M30.1')], 'Пример: фронт запроса ставит разрешение'),
              rung(SER(NO('%M30.1'), CMP('==', '%IW10', '7')), [COIL('%Q9.0')], 'Пример: мотор, если номер 7'),
              rung(N('%I9.1', '%M30.2'), [RESET('%M30.1')], 'Пример: задний фронт снимает разрешение')
            ]
          },
          task: 'Auto с самоподхватом, M_Sammelbahn от Auto. Фронт Anforderung_Palette (Hilfsmerker Flanke_Anf) ставит Freigabe, если Auto. Задний фронт любого B50x1_Ausgang (Hilfsmerker Flanke_50x1) или выключенный Auto сбрасывают Freigabe. Магазины 5041 (тип 4) и 5011 (тип 1): мотор от Freigabe И Palettentyp == тип. Первые две Palette: EURO EPAL, потом IND CHEP.',
          hint: 'Сеть сброса: четыре параллельные ветки с контактом N и ещё одна с НЗ Auto, справа (R) Freigabe.',
          check: {
            machine: L,
            steps: [
              tap('S1_Start'),
              until(c => auftrag(c).delivered >= 2 || c.line.faults.length > 0, 25000, 'Две Palette должны дойти до Schiene 5111'),
              expect(c => auftrag(c).delivered >= 2, 'Две Palette должны дойти до роботов без Störung'),
              wait(2000)
            ]
          },
          solution: [...palBase, magazin(3), magazin(0)]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w10-c1',
      title: 'Bereich Roboter 1-3 целиком',
      machine: R,
      tags: [autoTag],
      text: 'Программа для Bereich Roboter 1-3 с нуля: Auto (Start, Stop, Not-Halt), Hauptband, три Staustrecken, Verteilung по Staumelder, блокировка роботов. H2_Betrieb горит при Auto, H1_Stoerung горит, пока нажат Not-Halt. Во время работы Roboter 1 заблокируют на 15 секунд.',
      hint: 'Это уроки мира подряд плюс две катушки-лампы. Not-Halt Öffner: для H1 нужен НЗ-контакт.',
      par: 34,
      check: {
        machine: R,
        steps: [
          tap('S1_Start'),
          isOn('H2_Betrieb', 'Auto: H2 должна гореть'),
          noJam(10000, 'Stau на линии'),
          press('S4_R1_gesperrt'),
          wait(400),
          fn(c => { mark = inLane(c, '4112'); return null }),
          noJam(15000, 'Stau на линии'),
          fn(c => inLane(c, '4112') > mark ? 'Roboter 1 gesperrt, а коробки всё равно едут в 4112' : null),
          release('S4_R1_gesperrt'),
          noJam(8000, 'Stau на линии'),
          press('S0_NotHalt'),
          wait(60),
          expect(c => c.sig('H1_Stoerung') && !c.sig('M_Hauptband') && !c.read('Auto'), 'Not-Halt: всё стоит, H1 горит'),
          release('S0_NotHalt'),
          wait(60),
          isOff('H1_Stoerung', 'Not-Halt отпущен: H1 гаснет'),
          tap('S1_Start'),
          hold(on('M_Hauptband'), 500, 'Start после Not-Halt снова запускает линию')
        ]
      },
      solution: [...gesperrt, rung(NO('Auto'), [COIL('H2_Betrieb')]), rung(NC('S0_NotHalt'), [COIL('H1_Stoerung')])]
    },
    {
      id: 'w10-c2',
      title: 'Bereich Roboter 4-5 и Handplatz',
      machine: 'z-mitte',
      tags: [autoTag, { name: 'Anzahl_Hand', type: 'Int', address: '%MW40', comment: 'Коробок на Handplatz' }],
      text: 'Средняя часть: Hauptband M_Hauptband_Mitte, Staustrecken 4422, 4522 (Roboter 4) и 4622 (Roboter 5), Verteilung по Staumelder. Что не влезло к роботам, едет на Handplatz 2242, там коробки снимает человек. H4_Handplatz горит, пока на 2242 стоит коробка (B2242_Handplatz). Считай коробки на Handplatz в Anzahl_Hand, Quittieren S3 обнуляет счёт. Линия работает минуту без Stau.',
      hint: 'Как в Bereich 1-3, только теги с 44, 45, 46. Счётчик CTU на B2242_Handplatz, CV = Anzahl_Hand, R = S3_Quittieren.',
      par: 30,
      check: {
        machine: 'z-mitte',
        steps: [
          tap('S1_Start'),
          noJam(60000, 'Stau на линии'),
          expect(c => ['4422', '4522', '4622'].every(n => taken(c, n) >= 3), 'Каждая Staustrecke должна получать коробки'),
          expect(c => Math.abs(Number(c.read('Anzahl_Hand')) - inLane(c, '2242')) <= 1, 'Anzahl_Hand должен совпадать с числом коробок на Handplatz'),
          fn(c => c.sig('H4_Handplatz') === c.sig('B2242_Handplatz') ? null : 'H4 должна гореть, пока на Handplatz стоит коробка'),
          tap('S3_Quittieren'),
          expect(c => c.read('Anzahl_Hand') === 0, 'Quittieren обнуляет Anzahl_Hand')
        ]
      },
      solution: [
        auto,
        rung(NO('Auto'), [COIL('M_Hauptband_Mitte')]),
        ...['4422', '4522', '4622'].map(lane),
        ...['4422', '4522', '4622'].map(n => weiche(n)),
        rung(NO('B2242_Handplatz'), [COIL('H4_Handplatz')]),
        rung(SER(NO('B2242_Handplatz'), CTU('Z_Hand', '999', 'S3_Quittieren', 'Anzahl_Hand')), [])
      ]
    },
    {
      id: 'w10-c3',
      title: 'Leerpaletten всех типов',
      machine: L,
      tags: palTags,
      text: 'Роботы заказывают Palette всех четырёх типов вперемешку. Собери подачу пустых Palette для всех магазинов: 5011 IND CHEP (1), 5021 IND EPAL (2), 5031 EURO CHEP (3), 5041 EURO EPAL (4). Шесть заказов подряд без Störung. H2_Betrieb горит при Auto.',
      hint: 'Схема из урока, плюс сети для 5021 и 5031.',
      par: 40,
      check: {
        machine: L,
        steps: [
          tap('S1_Start'),
          isOn('H2_Betrieb', 'Auto: H2 должна гореть'),
          until(c => auftrag(c).delivered >= 6 || c.line.faults.length > 0, 70000, 'Шесть Palette должны дойти до роботов'),
          expect(c => auftrag(c).delivered >= 6, 'Шесть Palette должны дойти до роботов без Störung'),
          wait(2000)
        ]
      },
      solution: [...palBase, ...MAG.map((_, i) => magazin(i)), rung(NO('Auto'), [COIL('H2_Betrieb')])]
    },
    {
      id: 'w10-c4',
      title: 'Вся линия: Roboter 1-5',
      machine: 'z-gesamt',
      tags: [autoTag],
      text: 'Финал. Bereich Roboter 1-3 и Bereich 4-5 вместе: что не взяли роботы 1-3, едет по 2151/2152 в Bereich 4-5. Один Auto на всю линию, Not-Halt останавливает всё. Верни все сети обеих частей в одну программу. Во время смены Roboter 2 заблокируют. Две минуты без Stau, все пять роботов работают.',
      hint: 'Если Bereich 4-5 стоит, коробкам с 2151 некуда ехать, и Stau будет уже в Bereich 1-3.',
      par: 56,
      check: {
        machine: 'z-gesamt',
        steps: [
          tap('S1_Start'),
          noJam(40000, 'Stau на линии'),
          press('S5_R2_gesperrt'),
          noJam(40000, 'Stau на линии'),
          release('S5_R2_gesperrt'),
          noJam(40000, 'Stau на линии'),
          expect(c => [...LANES, '4422', '4522', '4622'].every(n => taken(c, n) >= 2), 'Все роботы должны брать коробки'),
          press('S0_NotHalt'),
          wait(60),
          expect(c => !c.sig('M_Hauptband') && !c.sig('M_Hauptband_Mitte'), 'Not-Halt: вся линия стоит')
        ]
      },
      solution: [
        ...gesperrt,
        rung(NO('Auto'), [COIL('M_Hauptband_Mitte')]),
        ...['4422', '4522', '4622'].map(lane),
        ...['4422', '4522', '4622'].map(n => weiche(n))
      ]
    }
  ]
}
