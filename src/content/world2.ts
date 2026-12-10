import { COIL, NC, NO, P, PAR, RESET, SER, SET, rung } from '../engine'
import { type Ctx, hold, isOff, isOn, off, on, press, release, tap, until, wait } from '../game/check'
import type { World } from './types'

const M = 'band'
const band = on('M1_Band')
const still = off('M1_Band')
const covered = (c: Ctx) => c.sig('B1_Ende')

export const world2: World = {
  id: 'w2',
  lessons: [
    {
      id: 'w2-l1',
      title: 'Пуск и стоп',
      machine: M,
      steps: [
        {
          text: 'Это **Band 1**: лента с мотором M1. Коробки приезжают слева и уезжают направо к Palettierer. На панели кнопки **Start S1**, **Stop S2**, красный грибок **Not-Halt S0** и **Quittieren S3** (подтвердить).\n\nВыход `M1_Band` (%Q0.0) включает мотор. Пока он 1, лента едет.\n\nПомнишь, как подключают кнопку Stop? Пока её **не нажимают**, на входе `S2_Stop` единица. Нажали, стал 0.'
        },
        {
          text: 'Самый простой пуск и стоп делается катушками S и R. Start включает мотор катушкой S, Stop выключает катушкой R.\n\nНо Stop должен выключать, когда его вход стал **0**. Значит перед катушкой R нужен контакт, который пропускает ток при 0. Это контакт с чертой `-|/|-`.\n\nПример на других данных: кнопка `%I5.0` включает вентилятор `%Q3.0`, а аварийная кнопка `%I5.1` (подключена так же, как Stop) выключает.',
          example: {
            networks: [
              rung(NO('%I5.0'), [SET('%Q3.0')], 'Пример: пуск'),
              rung(NC('%I5.1'), [RESET('%Q3.0')], 'Пример: стоп от размыкателя')
            ]
          },
          task: 'Start S1 запускает Band, Stop S2 останавливает.',
          hint: 'S1_Start -> (S) M1_Band. Контакт НЗ S2_Stop -> (R) M1_Band.',
          check: {
            machine: M,
            steps: [
              wait(100),
              isOff('M1_Band', 'Band поехал сам, без нажатия Start'),
              tap('S1_Start'),
              hold(band, 1500, 'После Start Band должен ехать'),
              tap('S2_Stop'),
              hold(still, 500, 'После Stop Band должен стоять')
            ]
          },
          solution: [rung(NO('S1_Start'), [SET('M1_Band')]), rung(NC('S2_Stop'), [RESET('M1_Band')])]
        }
      ]
    },
    {
      id: 'w2-l2',
      title: 'Самоподхват',
      machine: M,
      steps: [
        {
          text: 'На настоящих машинах пуск и стоп чаще делают **самоподхватом** (Selbsthaltung). Идея простая: выход сам себя держит. Всё в одной сети:\n\n**(Start ИЛИ сам выход) И Stop -> выход**\n\nНажал Start, ток дошёл, выход включился. Под Start стоит ветвь с контактом **самого выхода**: выход уже 1, поэтому этот контакт пропускает ток, даже когда Start отпустили. Выход держит сам себя.\n\nStop стоит дальше на той же линии. Нажали Stop, его вход стал 0, контакт перестал пропускать, выход выключился и больше себя не держит.\n\nПлюс: если пропадёт питание, мотор потом не поедет сам.',
          example: { networks: [rung(SER(PAR(NO('%I1.0'), NO('%Q2.0')), NO('%I1.1')), [COIL('%Q2.0')], 'Пример: самоподхват насоса %Q2.0')] },
          task: 'Собери для Band самоподхват: Start S1 запускает, Stop S2 останавливает. Если держать Start и Stop вместе, Band должен стоять.',
          hint: 'S1_Start, под ним ветвь с M1_Band. Дальше последовательно контакт НО S2_Stop. Справа катушка M1_Band.',
          check: {
            machine: M,
            steps: [
              wait(100),
              isOff('M1_Band', 'Band поехал без Start'),
              tap('S1_Start'),
              hold(band, 1500, 'После короткого нажатия Start Band должен ехать и дальше. Не хватает подхвата?'),
              tap('S2_Stop'),
              hold(still, 300, 'После Stop Band должен стоять'),
              press('S2_Stop'), press('S1_Start'),
              hold(still, 300, 'Start и Stop нажаты вместе: Stop главнее, Band должен стоять'),
              release('S1_Start'), release('S2_Stop')
            ]
          },
          solution: [rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop')), [COIL('M1_Band')])]
        }
      ]
    },
    {
      id: 'w2-l3',
      title: 'Not-Halt',
      machine: M,
      start: [rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop')), [COIL('M1_Band')], 'Band: самоподхват')],
      steps: [
        {
          text: '**Not-Halt** (аварийная остановка) это красный грибок на жёлтом фоне. Его бьют ладонью, и он **остаётся нажатым**. Чтобы отпустить, его поворачивают.\n\nNot-Halt подключён так же, как Stop: в покое на входе `S0_NotHalt` единица. Нажали, стал 0.\n\nВ настоящей машине Not-Halt выключает питание отдельным реле безопасности, программа его только видит. Но программа тоже должна всё остановить и **не запуститься сама**, когда грибок отпустили.\n\nСамоподхват это уже умеет: разорвал цепь, выход выключился и сам не включится. Значит Not-Halt ставим на ту же линию, что и Stop.',
          task: 'В программе уже есть самоподхват. Добавь в него Not-Halt S0: Band сразу встаёт и после отпускания грибка сам не едет.',
          hint: 'После контакта S2_Stop поставь контакт НО S0_NotHalt.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              hold(band, 800, 'После Start Band должен ехать'),
              press('S0_NotHalt'),
              hold(still, 500, 'Not-Halt нажат, а Band едет'),
              release('S0_NotHalt'),
              hold(still, 800, 'Грибок отпустили, а Band поехал сам. Это опасно'),
              tap('S1_Start'),
              hold(band, 500, 'После нового Start Band должен ехать')
            ]
          },
          solution: [rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('M1_Band')])],
          replaces: true
        },
        {
          text: 'Оператор должен видеть, что лента работает. Для этого на шкафу есть лампа **H2 Betrieb** (работа).\n\nКонтакт можно поставить на что угодно, даже на выход. Контакт выхода просто смотрит, включён этот выход или нет.',
          task: 'Добавь сеть: лампа H2_Betrieb горит, пока едет Band.',
          hint: 'Контакт НО M1_Band, катушка H2_Betrieb.',
          check: {
            machine: M,
            steps: [
              isOff('H2_Betrieb', 'Band стоит, а H2 горит'),
              tap('S1_Start'),
              hold(on('H2_Betrieb'), 500, 'Band едет, а H2 не горит'),
              tap('S2_Stop'),
              isOff('H2_Betrieb', 'Band встал, а H2 горит')
            ]
          },
          solution: [rung(NO('M1_Band'), [COIL('H2_Betrieb')])]
        }
      ]
    },
    {
      id: 'w2-l4',
      title: 'Störung и Quittieren',
      machine: M,
      tags: [{ name: 'Stoerung', type: 'Bool', address: '%M0.0', comment: 'Запомненная авария' }],
      start: [rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('M1_Band')], 'Band: самоподхват с Not-Halt')],
      steps: [
        {
          text: 'После аварии машину нельзя просто снова запустить. Сначала человек подходит, разбирается и **подтверждает** аварию кнопкой Quittieren. До этого горит лампа **H1 Störung** (авария).\n\nЧтобы помнить про аварию, используем меркер (ячейку памяти) `Stoerung` = `%M0.0`. Нужно четыре вещи:\n\n**1.** Not-Halt нажат (вход 0) -> (S) Stoerung.\n\n**2.** Нажат Quittieren И Not-Halt уже отпущен -> (R) Stoerung.\n\n**3.** Stoerung -> лампа H1.\n\n**4.** В самоподхват на линию добавить контакт с чертой Stoerung: пока авария не подтверждена, Band не запустить.'
        },
        {
          text: 'Пример на других данных: датчик перегрева `%I7.0` (подключён как Stop) запоминает аварию в меркер `%M5.0`, а кнопка `%I7.1` подтверждает, только если перегрева уже нет.',
          example: {
            networks: [
              rung(NC('%I7.0'), [SET('%M5.0')], 'Пример: запомнить аварию'),
              rung(SER(NO('%I7.1'), NO('%I7.0')), [RESET('%M5.0')], 'Пример: квитирование'),
              rung(NO('%M5.0'), [COIL('%Q7.0')], 'Пример: лампа аварии')
            ]
          },
          task: 'Сделай Störung с квитированием для Not-Halt: H1_Stoerung горит после Not-Halt, пока не нажали Quittieren S3 при отпущенном грибке. Пока Störung, Band не запускается.',
          hint: 'Три новые сети по шагам 1-3 и контакт НЗ Stoerung в самоподхвате.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              hold(band, 500, 'После Start Band должен ехать'),
              press('S0_NotHalt'),
              hold(c => !c.sig('M1_Band') && c.sig('H1_Stoerung'), 400, 'Not-Halt: Band должен встать, H1 Störung гореть'),
              tap('S3_Quittieren'),
              isOn('H1_Stoerung', 'Квитировать можно только после того, как грибок отпустили'),
              release('S0_NotHalt'),
              hold(on('H1_Stoerung'), 300, 'Грибок отпустили, но без Quittieren Störung должна гореть'),
              tap('S1_Start'),
              hold(still, 300, 'Störung не квитирована, а Band запустился'),
              tap('S3_Quittieren'),
              isOff('H1_Stoerung', 'После Quittieren H1 должна погаснуть'),
              tap('S1_Start'),
              hold(band, 400, 'После квитирования Start должен работать')
            ]
          },
          solution: [
            rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt'), NC('Stoerung')), [COIL('M1_Band')]),
            rung(NC('S0_NotHalt'), [SET('Stoerung')]),
            rung(SER(NO('S3_Quittieren'), NO('S0_NotHalt')), [RESET('Stoerung')]),
            rung(NO('Stoerung'), [COIL('H1_Stoerung')])
          ],
          replaces: true
        }
      ]
    },
    {
      id: 'w2-l5',
      title: 'Фронт: один импульс',
      machine: M,
      tags: [{ name: 'Flanke_B1', type: 'Bool', address: '%M1.0', comment: 'Память фронта B1' }],
      steps: [
        {
          text: 'В конце Band стоит **Lichtschranke B1** (световой барьер). Пока коробка закрывает луч, вход `B1_Ende` = 1.\n\nЧасто нужен не сам сигнал, а **момент**, когда он появился. Для этого есть контакт **P** `-|P|-`. Он пропускает ток только **один круг**, ровно когда сигнал стал из 0 в 1. Потом молчит, даже если сигнал так и остаётся 1.\n\nЧтобы заметить, что сигнал поменялся, контакту P нужно помнить, каким сигнал был раньше. Для этого у него снизу второе поле, туда пишешь свободный меркер. Один меркер на один контакт P.\n\nПример: каждое нажатие `%I2.5` один раз включает `%M8.0`.',
          example: { networks: [rung(P('%I2.5', '%M9.0'), [SET('%M8.0')], 'Пример: фронт, память в %M9.0')] },
          quiz: {
            q: 'Сигнал на входе держится 1 целых 10 циклов. Сколько циклов даёт ток контакт P?',
            options: ['10', '1', '0', '2: в начале и в конце'],
            correct: 1,
            explain: 'P срабатывает только когда сигнал стал из 0 в 1, и только на один круг. Для момента из 1 в 0 есть контакт N.'
          }
        },
        {
          text: 'Применим это так: Band останавливается, когда новая коробка **доехала** до B1. Если рабочий нажмёт Start, Band снова поедет, и та же коробка его второй раз не остановит: момент появления уже был, нового нет.',
          task: 'Start S1 ставит M1_Band (S), Stop S2 сбрасывает. Каждая новая коробка у B1 останавливает Band (фронт с меркером Flanke_B1).',
          hint: 'S1_Start -> (S) M1_Band. НЗ S2_Stop -> (R). P на B1_Ende с памятью Flanke_B1 -> (R) M1_Band.',
          check: {
            machine: M,
            steps: [
              tap('S1_Start'),
              until(covered, 8000, 'Коробка так и не дошла до B1. Band едет?'),
              wait(100),
              hold(still, 600, 'Коробка у B1, Band должен встать'),
              tap('S1_Start'),
              hold(band, 1500, 'После Start Band должен ехать дальше, даже если коробка ещё у B1'),
              until(c => !covered(c), 3000, 'Коробка должна уйти с B1'),
              until(covered, 8000, 'Следующая коробка не пришла'),
              wait(100),
              hold(still, 400, 'Следующая коробка у B1 тоже должна остановить Band')
            ]
          },
          solution: [
            rung(NO('S1_Start'), [SET('M1_Band')]),
            rung(NC('S2_Stop'), [RESET('M1_Band')]),
            rung(P('B1_Ende', 'Flanke_B1'), [RESET('M1_Band')])
          ]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w2-c1',
      title: 'Пульт целиком',
      machine: M,
      text: 'Сделай пульт Band: Start запускает, Stop и Not-Halt останавливают, после отпускания Not-Halt лента сама не едет. H2 Betrieb горит, пока Band едет. H1 Störung горит, пока Not-Halt нажат.',
      par: 9,
      check: {
        machine: M,
        steps: [
          wait(60),
          isOff('H1_Stoerung', 'Аварии нет, а H1 горит'),
          tap('S1_Start'),
          hold(c => c.sig('M1_Band') && c.sig('H2_Betrieb'), 600, 'После Start Band и H2 должны работать'),
          tap('S2_Stop'),
          hold(c => !c.sig('M1_Band') && !c.sig('H2_Betrieb'), 300, 'После Stop Band и H2 должны выключиться'),
          tap('S1_Start'),
          press('S0_NotHalt'),
          hold(c => !c.sig('M1_Band') && c.sig('H1_Stoerung'), 400, 'Not-Halt: Band стоит, H1 горит'),
          release('S0_NotHalt'),
          hold(c => !c.sig('M1_Band') && !c.sig('H1_Stoerung'), 400, 'Грибок отпустили: H1 гаснет, Band сам не едет')
        ]
      },
      solution: [
        rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('M1_Band')]),
        rung(NO('M1_Band'), [COIL('H2_Betrieb')]),
        rung(NC('S0_NotHalt'), [COIL('H1_Stoerung')])
      ]
    },
    {
      id: 'w2-c2',
      title: 'Без самозапуска',
      machine: M,
      tags: [{ name: 'Flanke_Start', type: 'Bool', address: '%M1.1', comment: 'Память фронта Start' }],
      text: 'Кнопка Start залипла. Сделай самоподхват с Stop и Not-Halt так, чтобы Band запускался только по **нажатию** Start (фронт), а не от удерживаемой кнопки. Если Start зажат, когда отпустили Not-Halt, Band не должен поехать.',
      hint: 'Вместо контакта НО на Start поставь контакт P.',
      par: 5,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          hold(band, 400, 'Start должен запускать Band'),
          press('S1_Start'),
          press('S0_NotHalt'),
          hold(still, 300, 'Not-Halt должен остановить Band'),
          release('S0_NotHalt'),
          hold(still, 800, 'Start зажат, грибок отпустили, а Band поехал. Нужен фронт'),
          release('S1_Start'),
          tap('S1_Start'),
          hold(band, 400, 'Новое нажатие Start должно запускать Band'),
          tap('S2_Stop'),
          hold(still, 300, 'Stop должен останавливать Band')
        ]
      },
      solution: [rung(SER(PAR(P('S1_Start', 'Flanke_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('M1_Band')])]
    },
    {
      id: 'w2-c3',
      title: 'Квитирование с остановкой',
      machine: M,
      tags: [{ name: 'Stoerung', type: 'Bool', address: '%M0.0', comment: 'Запомненная авария' }],
      text: 'Band работает от Start и Stop с самоподхватом. Not-Halt запоминается как Störung (H1 горит). Квитировать можно только при отпущенном Not-Halt и только когда Band стоит. Пока Störung, Band не запускается.',
      par: 11,
      check: {
        machine: M,
        steps: [
          tap('S1_Start'),
          hold(band, 300, 'Start должен запускать Band'),
          press('S0_NotHalt'),
          hold(c => !c.sig('M1_Band') && c.sig('H1_Stoerung'), 300, 'Not-Halt: Band стоит, H1 горит'),
          release('S0_NotHalt'),
          tap('S1_Start'),
          hold(still, 300, 'Störung не квитирована, Band не должен ехать'),
          tap('S3_Quittieren'),
          isOff('H1_Stoerung', 'После Quittieren H1 должна погаснуть'),
          tap('S1_Start'),
          hold(band, 300, 'После квитирования Start работает')
        ]
      },
      solution: [
        rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt'), NC('Stoerung')), [COIL('M1_Band')]),
        rung(NC('S0_NotHalt'), [SET('Stoerung')]),
        rung(SER(NO('S3_Quittieren'), NO('S0_NotHalt'), NC('M1_Band')), [RESET('Stoerung')]),
        rung(NO('Stoerung'), [COIL('H1_Stoerung')])
      ]
    }
  ]
}
