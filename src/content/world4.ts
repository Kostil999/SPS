import { CMP, COIL, CTD, CTU, MATH, NC, NO, P, PAR, RESET, SER, SET, rung } from '../engine'
import { Palettenplatz } from '../sim/devices'
import { type Ctx, expect, fn, hold, isOff, off, on, press, tap, until, wait } from '../game/check'
import type { World } from './types'

const M = 'palette'
const band = on('M1_Band')
const still = off('M1_Band')
const pal = (c: Ctx) => c.line.devices.find(d => d instanceof Palettenplatz) as Palettenplatz
const selfHold = rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('M1_Band')], 'Band: самоподхват')

export const world4: World = {
  id: 'w4',
  lessons: [
    {
      id: 'w4-l1',
      title: 'CTU: считаем коробки',
      machine: M,
      start: [selfHold],
      steps: [
        {
          text: 'Коробки едут по Band и падают на **Palette** (поддон). На Palette помещается 6 коробок. В конце ленты стоит световой барьер **B1**: каждая коробка один раз закрывает луч.\n\nСчитает **CTU**, счётчик вверх. Как кликер в руке: каждый щелчок плюс один.\n\n**CU** куда приходит щелчок: каждый раз, когда сигнал стал из 0 в 1, к счёту **CV** прибавляется 1. Контакт P тут не нужен, счётчик ловит этот момент сам.\n**PV** до скольки считать, например 6.\n**Q** = 1, когда насчитал PV или больше.\n**R** сброс: пока R = 1, счёт стоит на 0.\n\nКак у таймера, у счётчика своё имя, оно ставится само: `Z1`.',
          example: { networks: [rung(SER(NO('%I2.0'), CTU('Z_Flaschen', '24', '%I2.1')), [COIL('%Q3.0')], 'Пример: ящик на 24 бутылки')] },
          task: 'Самоподхват Band уже есть. Добавь сеть: CTU считает коробки на B1, при 6 загорается H4 Palette voll.',
          hint: 'B1_Ende, CTU с PV = 6, катушка H4_Palette_voll.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(on('H4_Palette_voll'), 25000, 'Шесть коробок проехали B1, а H4 не горит'),
              fn(c => (c.line.sunk.length >= 5 ? null : `H4 загорелась после ${c.line.sunk.length + 1} коробок, а нужно 6`))
            ]
          },
          solution: [rung(SER(NO('B1_Ende'), CTU('Z1', '6')), [COIL('H4_Palette_voll')])]
        }
      ]
    },
    {
      id: 'w4-l2',
      title: 'Полная Palette и смена',
      machine: M,
      start: [selfHold],
      steps: [
        {
          text: 'Полную Palette надо увезти, иначе седьмая коробка упадёт мимо. Смена Palette (Palettenwechsel) идёт так:\n\n**1.** Счётчик насчитал 6: Band стоп (R M1_Band) и команда увезти Palette (S `Y1_Palettenwechsel`).\n**2.** Palette уехала: датчик `B2_Palette_da` стал 0. Теперь команду можно снять (R), а счёт обнулить.\n**3.** Через 2 секунды приезжает пустая Palette, `B2_Palette_da` = 1. Оператор снова жмёт Start.\n\nКак обнулить счёт: в поле **R** счётчика пишут имя бита, а не ставят контакт. Поэтому делаем помощника: отдельная сеть, контакт с чертой `B2_Palette_da` -> катушка меркера, например `%M1.0`. А в поле R счётчика пишем `%M1.0`.\n\nПоля R и PV видно, если нажать на счётчик.'
        },
        {
          text: 'Пример на других данных: после 10 ящиков на `%I5.0` машина `%Q5.0` встаёт, `%Q5.1` зовёт погрузчик, а счёт обнуляется датчиком `%I5.1`.',
          example: {
            networks: [
              rung(SER(NO('%I5.0'), CTU('Z_Kisten', '10', '%M40.0')), [RESET('%Q5.0'), SET('%Q5.1')], 'Пример: 10 ящиков'),
              rung(NC('%I5.1'), [RESET('%Q5.1'), COIL('%M40.0')], 'Пример: ящики увезли, сброс')
            ]
          },
          task: 'В сети со счётчиком: при 6 коробках Band стоп и Y1_Palettenwechsel ставится. Когда Palette уехала, Y1 сбрасывается, счётчик обнуляется. Потом Start запускает следующую Palette.',
          hint: 'Сеть 1: B1_Ende -> CTU(PV 6, R = %M1.0) -> (R) M1_Band и (S) Y1_Palettenwechsel. Сеть 2: НЗ B2_Palette_da -> (R) Y1_Palettenwechsel и катушка %M1.0.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(still, 20000, 'После 6 коробок Band должен встать'),
              wait(500),
              expect(c => pal(c).load === 6, 'Band встал не на шестой коробке'),
              until(c => !c.sig('B2_Palette_da'), 1000, 'Palettenwechsel не запустился: нужна команда Y1_Palettenwechsel'),
              until(c => c.sig('B2_Palette_da'), 3000, 'Новая Palette не приехала'),
              wait(200),
              isOff('Y1_Palettenwechsel', 'Palette уже сменили, команду Y1 пора снять'),
              tap('S1_Start'),
              until(c => pal(c).load === 6 && !c.sig('M1_Band'), 20000, 'Вторая Palette тоже должна набраться ровно на 6 коробок'),
              expect(c => pal(c).pallets >= 1, 'Палет должно быть сменено не меньше одной')
            ]
          },
          solution: [
            rung(SER(NO('B1_Ende'), CTU('Z1', '6', '%M1.0')), [RESET('M1_Band'), SET('Y1_Palettenwechsel')]),
            rung(NC('B2_Palette_da'), [RESET('Y1_Palettenwechsel'), COIL('%M1.0')])
          ]
        }
      ]
    },
    {
      id: 'w4-l3',
      title: 'CV, сравнение и MOVE',
      machine: M,
      start: [selfHold],
      tags: [{ name: 'Anzahl', type: 'Int', address: '%MW10', comment: 'Коробок на Palette' }],
      steps: [
        {
          text: 'Сколько насчитано (**CV**), можно сохранить в ячейку для чисел, например `%MW10`. В одной такой ячейке помещается целое число (тип Int). Для этого у CTU есть поле CV: впиши туда тег `Anzahl`.\n\nЧисла сравнивает блок **CMP**. Он стоит в сети как контакт и пропускает ток, если сравнение верно. Бывает `==` (равно), `<>` (не равно), `>`, `<`, `>=`, `<=`.\n\nПример: если давление `%MW30` больше 50, горит `%Q4.2`.',
          example: { networks: [rung(CMP('>', '%MW30', '50'), [COIL('%Q4.2')], 'Пример: сравнение')] },
          task: 'Счётчик на B1 пишет CV в Anzahl. Лампа H2_Betrieb горит, когда на Palette 4 коробки и больше (как предупреждение Palette fast voll). Band останавливай при 6.',
          hint: 'Сеть 1: B1_Ende -> CTU(PV 6, CV = Anzahl) -> (R) M1_Band. Сеть 2: CMP Anzahl >= 4 -> H2_Betrieb.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(c => c.read('Anzahl') === 3, 15000, 'Anzahl не считает коробки'),
              isOff('H2_Betrieb', 'При 3 коробках H2 не должна гореть'),
              until(c => c.read('Anzahl') === 4, 5000, 'Anzahl не дошёл до 4'),
              wait(60),
              expect(on('H2_Betrieb'), 'Anzahl = 4, а H2 не горит'),
              until(still, 6000, 'При 6 коробках Band должен встать')
            ]
          },
          solution: [
            rung(SER(NO('B1_Ende'), CTU('Z1', '6', undefined, 'Anzahl')), [RESET('M1_Band')]),
            rung(CMP('>=', 'Anzahl', '4'), [COIL('H2_Betrieb')])
          ]
        },
        {
          text: '**MOVE** записывает число из IN в OUT1, пока к нему идёт ток. Он ставится справа, на место катушки.\n\n**ADD** (плюс), **SUB** (минус), **MUL** (умножить), **DIV** (разделить) берут IN1 и IN2 и пишут ответ в OUT.\n\nПример: по кнопке `%I3.3` в `%MW50` записывается 100.',
          example: { networks: [rung(NO('%I3.3'), [{ k: 'MOVE', id: 'ex-move', in: '100', out: '%MW50' }], 'Пример: MOVE')] },
          quiz: {
            q: 'В ступени контакт S1 и MOVE 5 -> %MW10. S1 не нажата. Что в %MW10?',
            options: ['5', '0', 'То, что было раньше', 'Ошибка'],
            correct: 2,
            explain: 'Без тока MOVE ничего не делает, и в ячейке остаётся старое число.'
          }
        }
      ]
    },
    {
      id: 'w4-l4',
      title: 'CTD: обратный счёт',
      machine: M,
      start: [selfHold],
      steps: [
        {
          text: '**CTD** считает вниз, как обратный отсчёт:\n\n**LD** загрузить: пока LD = 1, счёт ставится на PV.\n**CD** каждый щелчок минус один.\n**Q** = 1, когда дошёл до 0.\n\nТак считают, **сколько осталось** до конца заказа.\n\nПример: в магазине 20 этикеток. `%I4.4` загружает 20, каждый сигнал `%I4.5` минус одна, на нуле горит `%Q4.4`.',
          example: { networks: [rung(SER(NO('%I4.5'), CTD('Z_Etiketten', '20', '%I4.4')), [COIL('%Q4.4')], 'Пример: остаток этикеток')] },
          task: 'Quittieren S3 загружает в CTD 5 коробок. Каждая коробка на B1 отнимает одну. Когда остаток 0, Band стоит (R) и горит H4_Palette_voll.',
          hint: 'B1_Ende -> CTD(PV 5, LD = S3_Quittieren) -> (R) M1_Band и катушка H4_Palette_voll.',
          check: {
            machine: M,
            steps: [
              tap('S3_Quittieren'),
              tap('S1_Start'),
              until(still, 20000, 'После 5 коробок Band должен встать'),
              expect(c => c.line.sunk.length >= 4 && c.line.sunk.length <= 5, 'Band встал не после пятой коробки'),
              expect(on('H4_Palette_voll'), 'Остаток 0, H4 должна гореть'),
              tap('S3_Quittieren'),
              wait(100),
              isOff('H4_Palette_voll', 'После загрузки S3 остаток снова 5, H4 гаснет')
            ]
          },
          solution: [rung(SER(NO('B1_Ende'), CTD('Z1', '5', 'S3_Quittieren')), [RESET('M1_Band'), COIL('H4_Palette_voll')])]
        }
      ]
    },
    {
      id: 'w4-l5',
      title: 'Тот же код в FUP',
      machine: M,
      steps: [
        {
          text: '**FUP** это та же программа, только нарисованная квадратиками вместо проводов:\n\nконтакты друг за другом = квадрат **&** (И),\nветви одна под другой = квадрат **>=1** (ИЛИ),\nконтакт с чертой = вход с маленьким кружком,\nкатушка = квадрат **=**, а S и R = квадраты **S** и **R**.\n\nВверху редактора есть переключатель **KOP / FUP**. Программа одна, меняется только картинка: переключи и посмотри на свою. На заводе многие читают KOP, электрики постарше часто FUP.',
          quiz: {
            q: 'Как в FUP выглядит самоподхват (Start ИЛИ M1) И Stop -> M1?',
            options: ['Блок & со входами Start и M1, потом >=1', 'Блок >=1 (Start, M1), его выход и Stop в блок &, потом =', 'Только блок S', 'Так в FUP нельзя'],
            correct: 1,
            explain: 'Ветви одна под другой становятся квадратом >=1, а цепочка со Stop квадратом &.'
          }
        },
        {
          text: 'Собери сеть прямо в FUP: переключись на FUP и ставь элементы на кружки `+` у квадратов. Обычный контакт это простой вход, контакт с чертой это вход с кружком.',
          task: 'В виде FUP: H2_Betrieb горит, когда Band едет И на B1 нет коробки.',
          hint: 'Вход M1_Band, вход B1_Ende с отрицанием (НЗ), выход = H2_Betrieb.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              hold(c => c.sig('H2_Betrieb') === (c.sig('M1_Band') && !c.sig('B1_Ende')), 6000, 'H2 должна гореть, только когда Band едет и B1 свободна'),
              fn(c => (c.line.sunk.length > 0 ? null : 'Коробка так и не проехала B1, проверка неполная'))
            ]
          },
          solution: [selfHold, rung(SER(NO('M1_Band'), NC('B1_Ende')), [COIL('H2_Betrieb')])],
          replaces: true
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w4-c1',
      title: 'Palette без оператора',
      machine: M,
      text: 'Полный цикл без кнопок после первого Start: 6 коробок, Band стоп, Palettenwechsel, а когда новая Palette на месте, Band едет сам. Stop и Not-Halt останавливают работу.',
      hint: 'Заведи меркер Auto: Start ставит, Stop и Not-Halt сбрасывают. Band едет, когда Auto, Palette на месте и смены нет.',
      tags: [{ name: 'Auto', type: 'Bool', address: '%M1.3', comment: 'Автоматический режим' }],
      par: 15,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          until(c => pal(c).pallets >= 2, 60000, 'За минуту должны смениться две Palette без нажатий'),
          expect(c => !c.line.faults.length, 'Störung на машине'),
          tap('S2_Stop'),
          hold(still, 2000, 'Stop должен остановить Band'),
          tap('S1_Start'),
          until(band, 500, 'Start должен снова запускать Band'),
          press('S0_NotHalt'),
          hold(still, 3000, 'Not-Halt должен остановить Band')
        ]
      },
      solution: [
        rung(NO('S1_Start'), [SET('Auto')]),
        rung(PAR(NC('S2_Stop'), NC('S0_NotHalt')), [RESET('Auto')]),
        rung(SER(NO('Auto'), NO('B2_Palette_da'), NC('Y1_Palettenwechsel')), [COIL('M1_Band')]),
        rung(SER(NO('B1_Ende'), CTU('Z1', '6', '%M1.0')), [SET('Y1_Palettenwechsel')]),
        rung(NC('B2_Palette_da'), [RESET('Y1_Palettenwechsel'), COIL('%M1.0')])
      ]
    },
    {
      id: 'w4-c2',
      title: 'Счёт за смену',
      machine: M,
      start: [selfHold],
      tags: [
        { name: 'Gesamt', type: 'Int', address: '%MW20', comment: 'Коробок за смену' },
        { name: 'Flanke_B1', type: 'Bool', address: '%M2.0', comment: 'Память фронта B1' }
      ],
      text: 'Самоподхват уже есть. Считай все коробки за смену в теге Gesamt через ADD (не счётчиком). Quittieren S3 обнуляет Gesamt. При 5 коробках Band стоит.',
      hint: 'Фронт P на B1_Ende -> ADD Gesamt + 1 -> Gesamt. S3 -> MOVE 0 -> Gesamt. CMP Gesamt >= 5 -> (R) M1_Band.',
      par: 7,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          until(still, 20000, 'При 5 коробках Band должен встать'),
          expect(c => c.read('Gesamt') === 5, 'Gesamt должен быть 5'),
          tap('S3_Quittieren'),
          expect(c => c.read('Gesamt') === 0, 'S3 должна обнулить Gesamt'),
          tap('S1_Start'),
          until(c => c.read('Gesamt') === 1, 6000, 'После обнуления счёт должен идти заново'),
          wait(400),
          expect(c => c.read('Gesamt') === 1, 'Счёт растёт сам, без новых коробок. Не хватает фронта?')
        ]
      },
      solution: [
        selfHold,
        rung(P('B1_Ende', 'Flanke_B1'), [MATH('ADD', 'Gesamt', '1', 'Gesamt')]),
        rung(NO('S3_Quittieren'), [{ k: 'MOVE', id: 'c2m', in: '0', out: 'Gesamt' }]),
        rung(CMP('>=', 'Gesamt', '5'), [RESET('M1_Band')])
      ]
    },
    {
      id: 'w4-c3',
      title: 'Две Palette и конец смены',
      machine: M,
      text: 'Start запускает работу. Считай коробки (6 на Palette) и делай Palettenwechsel автоматически, как в первом испытании. После второй полной Palette линия стоит, горит H1_Stoerung как сигнал Schichtende, и Start больше не запускает Band, пока не нажмут Quittieren S3.',
      tags: [
        { name: 'Flanke_Pal', type: 'Bool', address: '%M1.1', comment: 'Память фронта Palette da' },
        { name: 'Ende', type: 'Bool', address: '%M1.2', comment: 'Смена окончена' }
      ],
      par: 18,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          until(c => c.sig('H1_Stoerung'), 60000, 'После двух Palette должна загореться H1'),
          wait(1000),
          expect(c => pal(c).pallets === 2, 'Должно быть ровно две Palette'),
          hold(still, 3000, 'Schichtende: Band должен стоять'),
          tap('S1_Start'),
          hold(still, 1000, 'Без Quittieren Start не должен запускать'),
          tap('S3_Quittieren'),
          isOff('H1_Stoerung', 'После Quittieren H1 гаснет'),
          tap('S1_Start'),
          until(band, 500, 'После Quittieren Start работает')
        ]
      },
      solution: [
        rung(SER(PAR(NO('S1_Start'), P('B2_Palette_da', 'Flanke_Pal'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt'), NC('Y1_Palettenwechsel'), NC('Ende')), [COIL('M1_Band')]),
        rung(SER(NO('B1_Ende'), CTU('Z1', '6', '%M1.0')), [SET('Y1_Palettenwechsel')]),
        rung(NC('B2_Palette_da'), [RESET('Y1_Palettenwechsel'), COIL('%M1.0')]),
        rung(SER(NO('Y1_Palettenwechsel'), CTU('Z2', '2', 'S3_Quittieren')), [SET('Ende')]),
        rung(NO('S3_Quittieren'), [RESET('Ende')]),
        rung(NO('Ende'), [COIL('H1_Stoerung')])
      ]
    }
  ]
}
