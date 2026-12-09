// World 10: Halle. The real line 270077 from zero: open from the start, every lesson runs on the full
// hall simulation (machine 'halle'). From the first lamp to the whole line in SCL.
import { CMP, COIL, MOVE, NC, NO, PAR, SER, rung, type Network } from '../engine'
import { type Ctx, expect, fn, hold, isOff, isOn, press, release, tap, until, wait } from '../game/check'
import { atEnd, Ausgang, Zelle } from '../sim/halle'
import { HALLE_BEISPIEL_SCL, HALLE_MERKER } from './halleProgramm'
import type { World } from './types'

const H = 'halle'
const betriebTag = HALLE_MERKER[0]
const schrittTag = { name: 'Schritt', type: 'Int' as const, address: '%MW10', comment: 'Schrittkette Transferwagen' }
const etikettTag = HALLE_MERKER[4]

const taken = (c: Ctx, conv: string) => c.line.sunk.filter(e => e.conv === conv).length
const onConv = (c: Ctx, ...ids: string[]) => ids.flatMap(id => c.line.items.get(id) ?? [])
const zelle = (c: Ctx, id: string) => c.line.devices.find(d => d instanceof Zelle && d.id === `z${id}`) as Zelle
const ausgang = (c: Ctx) => c.line.devices.find(d => d instanceof Ausgang) as Ausgang
const num = (c: Ctx, tag: string) => Number(c.read(tag))
const setLoad = (conv: string, load: number) => fn(c => {
  const p = atEnd(c.line, conv)
  if (!p) return `На ${conv} нет палеты`
  p.load = load
  return null
})
const clear = (conv: string) => fn(c => { c.line.items.set(conv, []); return null })
const putPallet = (conv: string, extra: { load?: number; wrap?: boolean }) => fn(c =>
  c.line.place(conv, c.line.newItem({ kind: 'palette', len: 80, ptype: 'EURO EPAL', ...extra })) ? null : `Место на ${conv} занято`)

// ---------- solutions, reused as start programs of later lessons
const betrieb = rung(SER(PAR(NO('S1_Start'), NO('Betrieb')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('Betrieb')], 'Betrieb: Selbsthaltung')
const h2 = rung(NO('Betrieb'), [COIL('H2_Betrieb')], 'Signalsäule grün')
const ZULAUF = ['M_2121', 'M_2122', 'M_2123', 'M_2131', 'M_2141']
const zulauf = ZULAUF.map(m => rung(NO('Betrieb'), [COIL(m)], `Band ${m.slice(2)}`))
const pusher = (p: string, acc: string, art: number) => rung(SER(CMP('==', `Art_${p}`, String(art)), NC(`B${acc}_Stau`)), [COIL(`Y_Pusher_${p}`)], `Pusher ${p}: Art. ${art}`)
const staustrecke = (acc: string) => rung(NO('Betrieb'), [COIL(`M_${acc}`)], `Staustrecke ${acc}`)
const pickpoint = (pick: string) => rung(SER(NO('Betrieb'), NC(`B${pick}_Pick`)), [COIL(`M_${pick}`)], `Pickpoint ${pick}`)
const LOW: [string, string, string, number][] = [
  ['2142', '4112', '4114', 1], ['2143', '4122', '4124', 2], ['2144', '4212', '4214', 3],
  ['2145', '4222', '4224', 4], ['2146', '4312', '4314', 5], ['2147', '4322', '4324', 6]
]
const TOP: [string, string, string, number][] = [['2232', '4422', '4424', 7], ['2233', '4522', '4524', 8], ['2234', '4622', '4624', 9]]
const laneNets = (l: [string, string, string, number]) => [pusher(l[0], l[1], l[3]), staustrecke(l[1]), pickpoint(l[2])]
const entstapler = (d: string) => {
  const out = d.slice(0, 3) + '4'
  return [
    rung(NO('Betrieb'), [COIL(`M_${out}`)], `Rollenbahn ${out}`),
    rung(SER(NO('Betrieb'), NC(`B${out}_Ende`)), [COIL(`Y_${d}_Vereinzeln`)], `Entstapler ${d}`)
  ]
}
const S = (n: number) => CMP('==', 'Schritt', String(n))
const go = (cond: Network['logic'], to: number, title: string) => rung(cond, [MOVE(String(to), 'Schritt')], title)
const atTarget = (st: number) => [NO('TC_in_Position'), CMP('==', 'TC_Position', String(st))]

// lesson 9: bring an empty pallet from 5034 to 4116
const tcA: Network[] = [
  go(SER(NO('Betrieb'), S(0), NC('P4116_belegt')), 10, 'Schritt 0: Endpunkt 4116 leer'),
  rung(S(10), [MOVE('5034', 'TC_Ziel')], 'Schritt 10: Ziel Entstapler 5034'),
  rung(SER(NO('Betrieb'), S(10), NC('TC_in_Position')), [COIL('TC_Fahren')], 'Fahren'),
  go(SER(S(10), ...atTarget(5034), NO('B5034_Ende')), 20, 'Am Entstapler, Palette da')
]
const tcB: Network[] = [
  rung(S(20), [COIL('TC_Aufnehmen')], 'Schritt 20: aufnehmen'),
  go(SER(S(20), NO('TC_5112_belegt')), 30, 'Leerpalette auf 5112')
]
const tcFull: Network[] = [
  tcA[0], tcA[1],
  rung(SER(NO('Betrieb'), PAR(S(10), S(30)), NC('TC_in_Position')), [COIL('TC_Fahren')], 'Fahren in Schritt 10 und 30'),
  tcA[3], ...tcB,
  rung(S(30), [MOVE('4116', 'TC_Ziel')], 'Schritt 30: Ziel Endpunkt 4116'),
  go(SER(S(30), ...atTarget(4116)), 40, 'Am Endpunkt'),
  rung(S(40), [COIL('TC_Abgeben')], 'Schritt 40: abgeben'),
  go(SER(S(40), NC('TC_5112_belegt'), NO('TC_Bereit')), 50, '5112 leer'),
  go(SER(S(50), NO('P4116_belegt')), 0, 'Palette steht auf 4116')
]

// lesson 10: wrapper and full pallet
const wickler = (w: string) => [
  rung(SER(NO('Betrieb'), PAR(NC(`B${w}_Wickelpos`), NO(`W${w}_Fertig`))), [COIL(`M_${w}`)], `Band ${w}`),
  rung(SER(NO('Betrieb'), NO(`B${w}_Wickelpos`), NC(`W${w}_Fertig`)), [COIL(`W${w}_Start`)], `Wickler ${w} Start`)
]
const voll: Network[] = [
  go(SER(NO('Betrieb'), S(0), NO('P4116_voll')), 10, 'Schritt 0: Palette 4116 voll'),
  rung(S(10), [MOVE('4116', 'TC_Ziel')], 'Schritt 10: Ziel 4116'),
  rung(SER(NO('Betrieb'), PAR(S(10), S(30)), NC('TC_in_Position')), [COIL('TC_Fahren')], 'Fahren'),
  go(SER(S(10), ...atTarget(4116)), 20, 'Am Endpunkt'),
  rung(S(20), [COIL('TC_Aufnehmen')], 'Schritt 20: volle Palette aufnehmen'),
  go(SER(S(20), NO('TC_5113_belegt')), 30, 'Palette auf 5113'),
  rung(S(30), [MOVE('7100', 'TC_Ziel')], 'Schritt 30: Ziel Wickler 7100'),
  go(SER(S(30), ...atTarget(7100)), 40, 'Am Wickler'),
  rung(S(40), [COIL('TC_Abgeben')], 'Schritt 40: abgeben'),
  go(SER(S(40), NC('TC_5113_belegt'), NO('TC_Bereit')), 0, 'abgegeben')
]

// lesson 11: labeller and exit
const E = (n: number) => CMP('==', 'Etikett_Schritt', String(n))
const ego = (cond: Network['logic'], to: number, title: string) => rung(cond, [MOVE(String(to), 'Etikett_Schritt')], title)
const etikett: Network[] = [
  ...['M_5211', 'M_5212', 'M_5221'].map(m => rung(NO('Betrieb'), [COIL(m)], `Band ${m.slice(2)}`)),
  ego(SER(E(0), NO('B5231_Etikettierpos')), 10, 'Palette unter Logopak'),
  ego(SER(E(10), NO('B5232_Stempel_unten')), 20, 'Etikett angedrückt'),
  ego(SER(E(20), NO('B5232_Stempel_oben')), 30, 'Stempel oben'),
  ego(SER(E(30), NC('B5231_Etikettierpos')), 0, 'Palette weg'),
  rung(SER(NO('Betrieb'), PAR(E(0), E(30))), [COIL('M_5231')], 'Band 5231'),
  rung(E(10), [COIL('Y_5232_Etikett_ab')], 'Stempel ab')
]
const ausfahrt: Network[] = [
  rung(NO('Betrieb'), [COIL('Y_5241_Drehen')], 'Drehtisch 5241 zum Lift'),
  ...['M_5241', 'M_5251', 'M_5302', 'M_G1'].map(m => rung(NO('Betrieb'), [COIL(m)], `Band ${m.slice(2)}`))
]

// ---------- SCL pieces for lesson 12
const sclBetrieb = `IF "S1_Start" AND "S2_Stop" AND "S0_NotHalt" THEN
  "Betrieb" := TRUE;
END_IF;
IF NOT "S2_Stop" OR NOT "S0_NotHalt" THEN
  "Betrieb" := FALSE;
END_IF;
"H2_Betrieb" := "Betrieb";
${ZULAUF.map(m => `"${m}" := "Betrieb";`).join('\n')}`
const sclLanes = `"M_2211" := "Betrieb";
"M_2231" := "Betrieb";
${[...LOW, ...TOP].map(([p, acc, pick, art]) => `"Y_Pusher_${p}" := ("Art_${p}" = ${art}) AND NOT "B${acc}_Stau";
"M_${acc}" := "Betrieb";
"M_${pick}" := "Betrieb" AND NOT "B${pick}_Pick";`).join('\n')}`

const START = 'S1_Start'

export const world10: World = {
  id: 'w10',
  lessons: [
    {
      id: 'r10-l1',
      title: 'Halle и SPS: первая лампа',
      machine: H,
      steps: [
        {
          text: 'Это **Halle**: вся Zentrale Palettierung 270077 как на работе. Коробки с упаковочных линий едут по Bändern, Scanner читает код, Sorter раздаёт их шести роботам LINEx. Роботы кладут коробки на палеты. Transferwagen возит пустые палеты от Entstapler к роботам, а полные к Wickler. Обмотанная палета получает этикетку Logopak, едет на Lift и дальше в зону G1, где её забирает Stapler.\n\nВсем этим управляет одна **SPS**, в Simulation это CPU 1516F. В этом мире мы шаг за шагом запрограммируем весь цех, начиная с одной лампы.',
          image: { src: 'zentrale-palettierung.jpg', alt: 'Экраны HMI линии Zentrale Palettierung' }
        },
        {
          text: 'SPS работает по кругу, этот круг называется **цикл** (Zyklus):\n\n1. Читает все **входы** (Eingänge, адреса `%I`): кнопки, Lichtschranken, сигналы роботов.\n2. Выполняет **программу** сверху вниз.\n3. Пишет **выходы** (Ausgänge, `%Q`): моторы Bänder, Pusher, лампы Signalsäule.\n\nЦикл длится 10-50 мс, поэтому кажется, что SPS реагирует мгновенно.\n\nУ каждого входа и выхода есть адрес и имя (Tag). Например `B4114_Pick` = `%I1.3`: Lichtschranke на Pickpoint 4114. `M_2121` = мотор Band 2121.',
          quiz: {
            q: 'Lichtschranke B2131_ID видит коробку. Это вход или выход SPS?',
            options: ['Выход: SPS включает Lichtschranke', 'Вход: SPS читает, есть ли коробка', 'Ни то ни другое, это сигнал робота', 'Merker'],
            correct: 1,
            explain: 'Датчики и кнопки это входы %I. SPS их читает в начале цикла. Моторы и лампы это выходы %Q.'
          }
        },
        {
          text: 'Программу в KOP рисуют как электрическую схему. Слева шина питания, справа **катушка** (Spule) выхода. Между ними **контакты** входов.\n\n**Schließer** `-| |-` пропускает ток, когда вход = 1. Катушка `-( )-` получает 1, если ток до неё дошёл.\n\nПример на других адресах: вход `%I8.0` включает выход `%Q8.0`.',
          example: { networks: [rung(NO('%I8.0'), [COIL('%Q8.0')], 'Пример: кнопка включает лампу')] },
          task: 'Зелёная лампа Signalsäule `H2_Betrieb` горит, пока нажата кнопка `S1_Start`.',
          hint: 'Одна сеть: Schließer S1_Start и катушка H2_Betrieb.',
          check: {
            machine: H,
            steps: [
              wait(100),
              isOff('H2_Betrieb', 'Без кнопки лампа не горит'),
              press(START), wait(100),
              isOn('H2_Betrieb', 'Кнопка нажата: H2_Betrieb должна гореть'),
              release(START), wait(100),
              isOff('H2_Betrieb', 'Кнопку отпустили: лампа гаснет')
            ]
          },
          solution: [rung(NO('S1_Start'), [COIL('H2_Betrieb')], 'H2 от Start')]
        },
        {
          text: 'Кнопки Stop и Not-Aus подключены как **Öffner**: пока их не трогают, на входе 1. Нажал, и цепь размыкается, вход = 0. Так безопаснее: если оборвётся провод, SPS тоже увидит 0 и остановит линию.\n\nЧтобы реагировать на 0, есть контакт **Öffner** `-|/|-`: он пропускает ток, когда вход = 0.\n\nПример: `-|/|- %I8.1` включает `%Q8.1`, когда на %I8.1 ноль.',
          example: { networks: [rung(NC('%I8.1'), [COIL('%Q8.1')], 'Пример: Öffner-контакт')] },
          task: 'Красная лампа `H1_Stoerung` горит, пока нажат Not-Aus `S0_NotHalt`.',
          hint: 'Входной сигнал Not-Aus при нажатии становится 0. Нужен контакт, который пропускает на нуле.',
          check: {
            machine: H,
            steps: [
              wait(100),
              isOff('H1_Stoerung', 'Not-Aus не нажат: красная лампа не горит'),
              press('S0_NotHalt'), wait(100),
              isOn('H1_Stoerung', 'Not-Aus нажат: H1_Stoerung должна гореть'),
              release('S0_NotHalt'), wait(100),
              isOff('H1_Stoerung', 'Not-Aus отпущен: лампа гаснет')
            ]
          },
          solution: [rung(NC('S0_NotHalt'), [COIL('H1_Stoerung')], 'H1 при Not-Aus')]
        }
      ]
    },
    {
      id: 'r10-l2',
      title: 'Betrieb: автоматика держится сама',
      machine: H,
      tags: [betriebTag],
      steps: [
        {
          text: 'Кнопка Start это **Taster**: отпустил, и вход снова 0. А линия должна ехать дальше. Для этого SPS запоминает состояние в **Merker**, это бит внутренней памяти (`%M`). У нас он называется `Betrieb` = `%M0.0`.\n\n**Selbsthaltung**: катушка Betrieb держит сама себя. Параллельно кнопке Start стоит контакт самого Betrieb. Последовательно Stop и Not-Aus, оба Öffner, значит в покое дают 1.\n\nПример на других адресах:',
          example: { networks: [rung(SER(PAR(NO('%I8.0'), NO('%M20.0')), NO('%I8.1')), [COIL('%M20.0')], 'Пример: Selbsthaltung')] },
          quiz: {
            q: 'Почему Stop в Selbsthaltung стоит как Schließer -| |-, а не Öffner?',
            options: ['Ошибка в примере', 'Кнопка подключена как Öffner: в покое вход 1, контакт замкнут. Нажали, вход 0, цепь рвётся', 'Так быстрее работает цикл', 'Чтобы Stop включал линию'],
            correct: 1,
            explain: 'Электрический Öffner в поле уже даёт 1 в покое. В программе ставим обычный контакт: пока 1, Betrieb держится.'
          }
        },
        {
          text: 'Собираем автоматику цеха.',
          task: 'Сделай `Betrieb` с Selbsthaltung: включается от `S1_Start`, выключается от `S2_Stop` и `S0_NotHalt`. Лампа `H2_Betrieb` показывает Betrieb.',
          hint: 'Две сети: Selbsthaltung как в примере, потом Betrieb -> H2_Betrieb.',
          check: {
            machine: H,
            steps: [
              tap(START), wait(200),
              isOn('H2_Betrieb', 'После Start H2_Betrieb горит'),
              wait(1000),
              isOn('H2_Betrieb', 'Кнопку отпустили, а Betrieb держится'),
              tap('S2_Stop'), wait(200),
              isOff('H2_Betrieb', 'Stop выключает Betrieb'),
              tap(START), wait(200),
              press('S0_NotHalt'), wait(200),
              isOff('H2_Betrieb', 'Not-Aus выключает Betrieb'),
              release('S0_NotHalt'), wait(500),
              isOff('H2_Betrieb', 'После Not-Aus линия сама не стартует, только снова Start')
            ]
          },
          solution: [betrieb, h2]
        }
      ]
    },
    {
      id: 'r10-l3',
      title: 'Zulauf: от упаковки до Überlauf',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2],
      steps: [
        {
          text: 'Путь коробки в начале цеха:\n\n**2111** Übergabe с упаковочной линии, своего мотора у нас нет.\n**2121, 2122** вертикальные Bänder.\n**2123** Band быстрее остальных, он делает **Lücke** между коробками.\n**2131** Band со Scanner, тут читается код.\n**2132** Kurve, **2141** Sorter вдоль роботов 1-3 и **2151**: все три на одном моторе `M_2141`.\n**2152, 2153** Überlauf и Handplatz: сюда уходит всё, что не забрали роботы.\n\nВключить Band значит дать 1 на его мотор: `M_2121`, `M_2122`, `M_2123`, `M_2131`, `M_2141`.'
        },
        {
          text: 'Важное правило цеха: **Stau**. Если Band едет, а следующий стоит, коробка упирается и Band трётся под ней. Через 2,5 с SPS линии ставит **Störung Stau**.\n\nПоэтому участок включают целиком: все Bänder по пути коробки.',
          quiz: {
            q: '2122 едет, 2123 стоит. Что будет?',
            options: ['Коробки перепрыгнут на 2131', 'Коробка упрётся в конце 2122, через пару секунд Störung Stau на 2122', 'Ничего, 2122 сам остановится', 'Scanner выдаст No-Read'],
            correct: 1,
            explain: 'Band сам не останавливается, это делает программа. Если следующий Band стоит, будет Stau.'
          }
        },
        {
          text: 'Пример: один мотор от автоматики другой машины.',
          example: { networks: [rung(NO('%M20.0'), [COIL('%Q8.0')], 'Пример: мотор от Merker')] },
          task: 'Включи от `Betrieb` все пять моторов Zulauf: `M_2121`, `M_2122`, `M_2123`, `M_2131`, `M_2141`. Коробки должны доезжать до Handplatz 2153.',
          hint: 'Пять одинаковых сетей: контакт Betrieb и катушка мотора.',
          check: {
            machine: H,
            steps: [
              tap(START),
              until(c => taken(c, '2153') >= 3, 30000, 'Коробки должны доезжать до Handplatz 2153'),
              tap('S2_Stop'), wait(100),
              isOff('M_2121', 'После Stop Band 2121 стоит'),
              isOff('M_2141', 'После Stop Sorter стоит')
            ]
          },
          solution: zulauf
        },
        {
          text: 'Почему 2123 быстрее? На 2121 и 2122 коробки едут вплотную. Когда коробка переходит на быстрый Band, она убегает вперёд, и между ней и следующей появляется **Lücke**. Без Lücke Scanner не отличит две коробки, а Pusher толкнёт сразу две.',
          quiz: {
            q: 'Зачем нужна Lücke между коробками?',
            options: ['Чтобы меньше тратить электричество', 'Чтобы Scanner и Pusher видели каждую коробку отдельно', 'Так красивее на HMI', 'Чтобы роботы отдыхали'],
            correct: 1,
            explain: 'Каждая коробка должна пройти Scanner и Pusher одна. Lücke делает их отдельными.'
          }
        }
      ]
    },
    {
      id: 'r10-l4',
      title: 'Scanner и артикулы',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2, ...zulauf],
      steps: [
        {
          text: 'На 2131 Scanner читает код каждой коробки. Дальше её ведёт **Tracking**: SPS знает, какая коробка где едет. Для каждого Pusher есть слово (Int) `Art_2142`, `Art_2143` и так далее: номер артикула коробки, которая сейчас перед этим Pusher.\n\n**0** значит: коробки нет или она **NIO** (No-Read, открытый клапан, двойная). NIO никогда не идёт к роботу, она уезжает в Überlauf.\n\nУ каждого Pickpoint свой артикул: 4112 = Art. 1, 4122 = Art. 2 ... 4622 = Art. 9. Таблица есть в TIA Portal на вкладке Anweisungen.'
        },
        {
          text: 'Число сравнивают блоком **CMP ==** (Vergleich). У него два входа: что сравнить и с чем. Если равны, блок пропускает ток, как замкнутый контакт.\n\nПример: лампа `%Q8.2` горит, когда в слове `%MW30` число 5.',
          example: { networks: [rung(CMP('==', '%MW30', '5'), [COIL('%Q8.2')], 'Пример: сравнение')] },
          task: 'Оранжевая лампа `H3_Warnung` горит, когда перед Pusher 2142 едет коробка с артикулом 1 (`Art_2142` = 1).',
          hint: 'Блок CMP == между шиной и катушкой. Вверху Art_2142, внизу 1.',
          check: {
            machine: H,
            steps: [
              tap(START),
              until(c => c.sig('H3_Warnung'), 30000, 'H3_Warnung ни разу не загорелась: Art. 1 должна проезжать за 30 с'),
              hold(c => c.sig('H3_Warnung') === (num(c, 'Art_2142') === 1), 10000, 'H3_Warnung горит только когда Art_2142 = 1')
            ]
          },
          solution: [rung(CMP('==', 'Art_2142', '1'), [COIL('H3_Warnung')], 'H3 bei Art. 1')]
        }
      ]
    },
    {
      id: 'r10-l5',
      title: 'Pusher и Staustrecke 4112',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2, ...zulauf],
      steps: [
        {
          text: '**Pusher** стоит в конце участка Sorter. Если в момент, когда коробка доехала до него, `Y_Pusher_2142` = 1, коробка уходит в **Staustrecke 4112**. Если 0, едет дальше.\n\nStaustrecke это роликовый накопитель, коробки там стоят в очереди к роботу. У неё свой мотор `M_4112` и **Staumelder** `B4112_Stau` в начале: если он видит коробку, Staustrecke полная. Толкать в полную нельзя: коробка не влезет, встанет на Sorter, и будет Stau.\n\nПример на других данных: клапан `%Q8.3` открыт, если в `%MW30` число 2 и датчик `%I8.4` свободен.',
          example: { networks: [rung(SER(CMP('==', '%MW30', '2'), NC('%I8.4')), [COIL('%Q8.3')], 'Пример: сравнение и Öffner-контакт')] },
          task: 'Pusher 2142 толкает только Art. 1 и только если Staustrecke не полная. `M_4112` едет от Betrieb.',
          hint: 'Две сети. В первой CMP == для Art_2142 и Öffner-контакт B4112_Stau, катушка Y_Pusher_2142.',
          check: {
            machine: H,
            steps: [
              tap(START),
              until(c => onConv(c, '4112', '4114').length >= 4, 45000, 'В Staustrecke 4112 должны набраться коробки Art. 1'),
              fn(c => onConv(c, '4112', '4114').every(x => x.article === 1 && !x.nio) ? null : 'В 4112 попала коробка не Art. 1'),
              wait(15000),
              fn(c => onConv(c, '4112', '4114').every(x => x.article === 1) ? null : 'В 4112 попала коробка не Art. 1')
            ]
          },
          solution: [pusher('2142', '4112', 1), staustrecke('4112')]
        },
        {
          text: 'Из Staustrecke коробка переходит на **Pickpoint 4114**. На его конце Lichtschranke `B4114_Pick`. Робот берёт коробку только с **неподвижного** Pickpoint: если Band поедет, пока захват опускается, будет Störung.\n\nЗначит: Pickpoint едет, пока на его конце нет коробки.',
          quiz: {
            q: 'Робот 1 опускает захват. Что будет, если `M_4114` сейчас включится?',
            options: ['Робот подождёт', 'Störung: Band поехал во время захвата', 'Коробка сама уедет к 4116', 'Ничего'],
            correct: 1,
            explain: 'Поэтому мотор Pickpoint выключают, как только B4114_Pick видит коробку.'
          },
          task: '`M_4114` едет от Betrieb, пока `B4114_Pick` не видит коробку. Робот 1 должен начать класть коробки на палету 4116.',
          hint: 'Контакт Betrieb и Öffner-контакт B4114_Pick последовательно.',
          check: {
            machine: H,
            steps: [
              tap(START),
              until(c => zelle(c, '4100').placed >= 2, 60000, 'Робот 1 должен положить на 4116 хотя бы 2 коробки')
            ]
          },
          solution: [pickpoint('4114')]
        }
      ]
    },
    {
      id: 'r10-l6',
      title: 'Роботы LINEx и Endpunkte',
      machine: H,
      tags: [betriebTag],
      steps: [
        {
          text: 'Шесть роботов LINEx. **Роботы 1-3** (ячейки 4100, 4200, 4300) стоят на нижнем уровне, у каждого два Pickpoint и два места для палет, это схема 2x2. **Роботы 4-6** (4400, 4500, 4600) работают от верхнего уровня, у каждого один Pickpoint и одна палета.\n\nМесто палеты называется **Endpunkt**: 4116, 4126, 4216 ... 4626. У робота своя Steuerung, наша SPS только обменивается с ним сигналами:\n\n`P4116_belegt` палета стоит на Endpunkt.\n`P4116_voll` палета полная (в Simulation 16 коробок), робот ждёт Transferwagen.\n\nУ каждого Endpunkt свой тип палеты: EURO EPAL, EURO CHEP, IND EPAL или IND CHEP.'
        },
        {
          text: 'Контакты можно ставить **параллельно**: это ИЛИ. Ток проходит, если замкнута хотя бы одна ветка.\n\nПример: лампа `%Q8.5` горит, если `%I8.6` или `%I8.7`.',
          example: { networks: [rung(PAR(NO('%I8.6'), NO('%I8.7')), [COIL('%Q8.5')], 'Пример: ИЛИ')] },
          task: '`H3_Warnung` горит, когда у робота 1 полная хотя бы одна палета: `P4116_voll` или `P4126_voll`.',
          hint: 'Два Schließer параллельно, справа катушка H3_Warnung.',
          check: {
            machine: H,
            steps: [
              wait(200),
              isOff('H3_Warnung', 'Палеты пустые: H3 не горит'),
              setLoad('4126', 16), wait(200),
              isOn('H3_Warnung', 'Палета 4126 полная: H3 горит'),
              setLoad('4126', 0), setLoad('4116', 16), wait(200),
              isOn('H3_Warnung', 'Палета 4116 полная: H3 горит'),
              setLoad('4116', 3), wait(200),
              isOff('H3_Warnung', 'Обе не полные: H3 гаснет')
            ]
          },
          solution: [rung(PAR(NO('P4116_voll'), NO('P4126_voll')), [COIL('H3_Warnung')], 'H3: Robot 1 braucht den Transferwagen')]
        }
      ]
    },
    {
      id: 'r10-l7',
      title: 'Entstapler: пустые палеты',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2],
      steps: [
        {
          text: 'Слева от роботов четыре магазина пустых палет: **5011 IND CHEP, 5021 IND EPAL, 5031 EURO EPAL, 5041 EURO CHEP**. Погрузчик ставит туда стопки.\n\n**Entstapler** 5013, 5023, 5033, 5043 отделяет от стопки одну палету и ставит её на **Rollenbahn** 5014, 5024, 5034, 5044. Rollenbahn везёт её к рельсу, на конце Lichtschranke `B5034_Ende`. Там палету забирает Transferwagen.\n\nКогда стопка кончилась, приходит `B5033_Stapel_leer`.'
        },
        {
          text: 'Entstapler реагирует на **Flanke**: на переход сигнала `Y_5033_Vereinzeln` из 0 в 1. Если держать 1 постоянно, он даст одну палету и будет ждать, пока сигнал не упадёт и снова не поднимется.',
          quiz: {
            q: '`Y_5033_Vereinzeln` = 1 уже 10 секунд. Сколько палет вышло?',
            options: ['Десять', 'Одна: Entstapler считает только фронт 0 -> 1', 'Ноль', 'Столько, сколько поместится'],
            correct: 1,
            explain: 'Одна палета на один фронт. Чтобы получить следующую, сигнал должен упасть в 0 и снова подняться.'
          }
        },
        {
          text: 'Хорошее правило: просить новую палету, когда место у рельса свободно. Сигнал падает, когда палета доехала до `B5034_Ende`, и поднимается снова, когда Transferwagen её забрал. Так получается ровно одна палета на одну.',
          example: { networks: [rung(SER(NO('%M20.0'), NC('%I8.2')), [COIL('%Q8.6')], 'Пример: запрос, пока место свободно')] },
          task: 'Для EURO EPAL: `M_5034` едет от Betrieb, `Y_5033_Vereinzeln` = Betrieb и место `B5034_Ende` свободно.',
          hint: 'Две сети. Во второй Betrieb и Öffner-контакт B5034_Ende.',
          check: {
            machine: H,
            steps: [
              tap(START),
              until(c => c.sig('B5034_Ende'), 10000, 'Палета должна доехать до B5034_Ende'),
              wait(1000),
              fn(c => onConv(c, '5034').length === 1 ? null : 'На 5034 должна быть ровно одна палета'),
              clear('5034'),
              until(c => c.sig('B5034_Ende'), 10000, 'Палету забрали: Entstapler должен дать следующую'),
              hold(c => onConv(c, '5034').length <= 1, 3000, 'Больше одной палеты на 5034 не нужно')
            ]
          },
          solution: entstapler('5033')
        }
      ]
    },
    {
      id: 'r10-l8',
      title: 'Transferwagen: ехать к станции',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2, ...entstapler('5033')],
      steps: [
        {
          text: '**Transferwagen 5111** ездит по рельсу над роботами. На нём две Rollenbahn: **5112** для пустой палеты и **5113** для полной.\n\nСтанции называются по номерам с HMI: 5014-5044 у Entstapler, 4116-4626 Endpunkte роботов, 7100 и 7200 Wickler. Номер станции SPS пишет в слово `TC_Ziel` (Int), потом даёт `TC_Fahren`. Wagen едет, пока TC_Fahren = 1.\n\nОбратно приходят `TC_Position` (номер станции, где стоит Wagen, или 0) и `TC_in_Position` (стоит на цели).'
        },
        {
          text: 'Чтобы записать число в слово, есть блок **MOVE**: IN -> OUT1. Он копирует значение, пока на него приходит ток.\n\nПример: при `%M20.0` записать 250 в `%MW40`.',
          example: { networks: [rung(NO('%M20.0'), [MOVE('250', '%MW40')], 'Пример: MOVE')] },
          task: 'При Betrieb запиши 5034 в `TC_Ziel`. `TC_Fahren` = Betrieb и Wagen ещё не в позиции (`TC_in_Position` = 0). Wagen должен доехать до Entstapler 5034 и встать.',
          hint: 'Две сети: Betrieb -> MOVE 5034 в TC_Ziel. Betrieb и Öffner-контакт TC_in_Position -> TC_Fahren.',
          check: {
            machine: H,
            steps: [
              tap(START),
              until(c => num(c, 'TC_Position') === 5034, 10000, 'Transferwagen должен доехать до 5034'),
              hold(c => num(c, 'TC_Position') === 5034 && !c.sig('TC_Fahren'), 2000, 'На месте Wagen стоит, TC_Fahren выключен')
            ]
          },
          solution: [
            rung(NO('Betrieb'), [MOVE('5034', 'TC_Ziel')], 'Ziel 5034'),
            rung(SER(NO('Betrieb'), NC('TC_in_Position')), [COIL('TC_Fahren')], 'Fahren bis in Position')
          ]
        },
        {
          text: 'Ловушка, на которой ошибаются и на настоящей линии: `TC_in_Position` относится к **старой** цели, пока Wagen не прочитал новую. В тот цикл, где ты сменил TC_Ziel, сигнал ещё 1. Надёжно проверять оба: TC_in_Position и TC_Position == TC_Ziel.',
          quiz: {
            q: 'Wagen стоит на 5034. В этом цикле в TC_Ziel записали 4116. Что покажет TC_in_Position в этом же цикле?',
            options: ['0, Wagen ведь уже едет', '1: сигнал ещё про старую цель 5034', 'Ошибку', '4116'],
            correct: 1,
            explain: 'Wagen увидит новую цель только после цикла. Поэтому для перехода в Schrittkette проверяют ещё и TC_Position.'
          }
        }
      ]
    },
    {
      id: 'r10-l9',
      title: 'Schrittkette: пустая палета к роботу',
      machine: H,
      tags: [betriebTag, schrittTag],
      start: [betrieb, h2, ...entstapler('5033')],
      steps: [
        {
          text: 'Transferwagen работает по шагам: доехать, взять, доехать, отдать. Это **Schrittkette**. Номер шага храним в слове `Schritt` (%MW10):\n\n**0** ждём: Endpunkt 4116 пустой.\n**10** едем к 5034.\n**20** берём палету на 5112 (`TC_Aufnehmen`).\n**30** едем к 4116.\n**40** отдаём палету (`TC_Abgeben`).\n**50** ждём, пока палета встанет на 4116, потом снова 0.\n\nКаждый шаг узнаём по CMP == Schritt. **Переход** это сеть: текущий шаг И условие -> MOVE нового номера в Schritt.\n\nПример на других данных: из шага 5 в шаг 6 по датчику %I8.3.',
          example: { networks: [rung(SER(CMP('==', '%MW50', '5'), NO('%I8.3')), [MOVE('6', '%MW50')], 'Пример: переход 5 -> 6')] }
        },
        {
          text: 'Начнём: шаги 0 и 10. В проверке палету с 4116 уберут, чтобы роботу понадобилась пустая.',
          task: 'Шаг 0 -> 10: Betrieb, Schritt = 0, `P4116_belegt` = 0. В шаге 10 MOVE 5034 в TC_Ziel и TC_Fahren (Betrieb, шаг 10, не in Position). Шаг 10 -> 20: Wagen in Position, `TC_Position` = 5034 и `B5034_Ende`.',
          hint: 'Четыре сети. Переход 10 -> 20: CMP Schritt == 10, Schließer TC_in_Position, CMP TC_Position == 5034, Schließer B5034_Ende, справа MOVE 20 в Schritt.',
          check: {
            machine: H,
            steps: [
              clear('4116'),
              tap(START),
              until(c => num(c, 'Schritt') === 20, 15000, 'Schrittkette должна дойти до шага 20 у Entstapler 5034'),
              expect(c => num(c, 'TC_Position') === 5034, 'В шаге 20 Wagen стоит на 5034')
            ]
          },
          solution: tcA
        },
        {
          text: 'Шаг 20: `TC_Aufnehmen` = 1. Wagen закатывает палету на 5112, это около секунды. Когда `TC_5112_belegt` = 1, идём в шаг 30.',
          task: 'Шаг 20 -> `TC_Aufnehmen`. Переход 20 -> 30 по `TC_5112_belegt`.',
          hint: 'Две сети: CMP Schritt == 20 -> катушка TC_Aufnehmen. CMP == 20 и TC_5112_belegt -> MOVE 30.',
          check: {
            machine: H,
            steps: [
              clear('4116'),
              tap(START),
              until(c => c.sig('TC_5112_belegt') && num(c, 'Schritt') === 30, 20000, 'Палета должна оказаться на 5112, Schritt = 30')
            ]
          },
          solution: tcB
        },
        {
          text: 'Последние шаги. TC_Fahren теперь нужен в шагах 10 **и** 30: поставь в сеть Fahren параллельно CMP == 10 и CMP == 30. Двух сетей с одной катушкой не делай: сработает только последняя.\n\nШаг 30: MOVE 4116 в TC_Ziel. Переход в 40 на цели. Шаг 40: `TC_Abgeben`. Когда 5112 пустая и `TC_Bereit`, шаг 50. Шаг 50 ждёт `P4116_belegt` и возвращает 0.',
          task: 'Доведи палету до Endpunkt 4116: шаги 30, 40, 50 и сеть Fahren для шагов 10 и 30.',
          hint: 'Переход 30 -> 40: CMP == 30, TC_in_Position, CMP TC_Position == 4116.',
          check: {
            machine: H,
            steps: [
              clear('4116'),
              tap(START),
              until(c => c.sig('P4116_belegt'), 30000, 'На Endpunkt 4116 должна встать пустая палета'),
              until(c => num(c, 'Schritt') === 0, 3000, 'После этого Schrittkette возвращается в шаг 0'),
              hold(c => num(c, 'Schritt') === 0 && !c.sig('TC_5112_belegt'), 4000, 'Палета стоит, Wagen ждёт в шаге 0')
            ]
          },
          solution: [betrieb, h2, ...entstapler('5033'), ...tcFull],
          replaces: true
        }
      ]
    },
    {
      id: 'r10-l10',
      title: 'Wickler и полная палета',
      machine: H,
      tags: [betriebTag, schrittTag],
      start: [betrieb, h2],
      steps: [
        {
          text: 'Полную палету обматывают плёнкой **Strema-Wickler** 7100 или 7200. Палета приезжает по Band 7100, на `B7100_Wickelpos` её надо остановить, дать фронт `W7100_Start`, ждать `W7100_Fertig` и ехать дальше. Если Band поедет во время обмотки, плёнка рвётся: Störung.\n\nДальше палета уходит на Drehtisch 5211.',
          task: 'Band `M_7100` едет от Betrieb, кроме момента, когда палета на Wickelpos и ещё не готова. `W7100_Start`: Betrieb, палета на Wickelpos, не Fertig. В проверке на 7100 поставят полную палету.',
          hint: 'Band: Betrieb и (Öffner B7100_Wickelpos ИЛИ Schließer W7100_Fertig). Start: Betrieb, B7100_Wickelpos, Öffner W7100_Fertig.',
          check: {
            machine: H,
            steps: [
              putPallet('7100', { load: 16 }),
              tap(START),
              until(c => !c.sig('B7100_Wickelpos') && onConv(c, '7100', '5211').some(x => x.wrap), 20000, 'Палета должна обмотаться и уехать с Wickelpos')
            ]
          },
          solution: wickler('7100')
        },
        {
          text: 'Теперь Transferwagen везёт полную палету от робота к Wickler. Это снова Schrittkette, как в прошлом уроке, только с 5113:\n\n**0** ждём `P4116_voll`.\n**10** едем к 4116.\n**20** `TC_Aufnehmen`, полная палета уходит на 5113.\n**30** едем к 7100.\n**40** `TC_Abgeben`, потом снова 0.',
          task: 'Собери Schrittkette для полной палеты 4116 -> Wickler 7100. Wickler из прошлого шага остаётся. В проверке палета 4116 станет полной.',
          hint: 'Сеть Fahren одна: Betrieb, (CMP == 10 ИЛИ CMP == 30), Öffner TC_in_Position. Переход 40 -> 0: TC_5113_belegt = 0 и TC_Bereit.',
          check: {
            machine: H,
            steps: [
              setLoad('4116', 16),
              tap(START),
              until(c => onConv(c, '7100', '5211').some(x => x.wrap && (x.load ?? 0) > 0), 30000, 'Полная палета с 4116 должна обмотаться на Wickler 7100')
            ]
          },
          solution: voll
        }
      ]
    },
    {
      id: 'r10-l11',
      title: 'Logopak, Lift и Stapler',
      machine: H,
      tags: [betriebTag, etikettTag],
      start: [betrieb, h2],
      steps: [
        {
          text: 'После Wickler палета едет по Drehtischen 5211, 5221 и Rollenbahn 5212 к **Etikettierplatz 5231**. Над ним **Logopak 5232** клеит этикетку (NVE). Последовательность как у Etikettierer из мира 5:\n\n**0** Band 5231 едет, ждём `B5231_Etikettierpos`.\n**10** Band стоит, `Y_5232_Etikett_ab`, ждём `B5232_Stempel_unten`.\n**20** Stempel вверх, ждём `B5232_Stempel_oben`.\n**30** Band едет, пока палета не уйдёт с Lichtschranke, потом 0.\n\nШаг в слове `Etikett_Schritt`.',
          task: 'Моторы `M_5211`, `M_5212`, `M_5221` от Betrieb. Schrittkette Logopak: переходы 0-10-20-30-0, `M_5231` в шагах 0 и 30, `Y_5232_Etikett_ab` в шаге 10. В проверке на 5211 поставят обмотанную палету.',
          hint: 'Band 5231: Betrieb и (CMP Etikett_Schritt == 0 ИЛИ == 30).',
          check: {
            machine: H,
            steps: [
              putPallet('5211', { load: 16, wrap: true }),
              tap(START),
              until(c => onConv(c, '5241').some(x => x.label === 'ok'), 25000, 'Палета с этикеткой должна доехать до Drehtisch 5241')
            ]
          },
          solution: etikett
        },
        {
          text: '**Drehtisch 5241** поворачивает палету к Lift. Если `Y_5241_Drehen` = 0, палета уезжает прямо на **NOT OK 5261**. Дальше Rollenbahn 5251, 5252, 5301 (один мотор `M_5251`), **Lift 5302** (`M_5302`) и зона **G1** 5303-5307 (один мотор `M_G1`). На 5307 палету забирает Stapler. Он проверит: есть плёнка и этикетка, иначе Störung.',
          task: 'Палета должна дойти до Stapler: `Y_5241_Drehen`, `M_5241`, `M_5251`, `M_5302`, `M_G1` от Betrieb.',
          hint: 'Пять простых сетей от Betrieb.',
          check: {
            machine: H,
            steps: [
              putPallet('5211', { load: 16, wrap: true }),
              tap(START),
              until(c => ausgang(c).good >= 1, 45000, 'Stapler должен забрать палету с 5307')
            ]
          },
          solution: ausfahrt
        }
      ]
    },
    {
      id: 'r10-l12',
      title: 'Вся Halle в SCL',
      machine: H,
      lang: 'SCL',
      tags: HALLE_MERKER,
      steps: [
        {
          text: 'Для всего цеха KOP становится длинным: девять Pusher, девять Staustrecken, шесть роботов. На работе такие участки пишут на **SCL**, текстовом языке. Та же логика словами:\n\n`"Tag" := выражение;` присвоить.\n`AND`, `OR`, `NOT` логика, `=` сравнение.\n`IF условие THEN ... END_IF;` если.\n\nПример на других тегах:\n\n`"Lampe" := "Taster1" AND NOT "Stoerung";`\n`IF "Taster2" THEN "Zaehler" := 0; END_IF;`',
          example: { networks: [], scl: '// Пример на других тегах\n"Motor_X" := "Auto" AND NOT "Voll_X";\nIF "Reset" THEN\n  "Schritt_X" := 0;\nEND_IF;' }
        },
        {
          text: 'Selbsthaltung в SCL пишут двумя IF: один включает, второй выключает.',
          task: 'В SCL: Betrieb от Start, выключение от Stop и Not-Aus, `H2_Betrieb` := Betrieb, пять моторов Zulauf от Betrieb. Коробки должны доезжать до 2153.',
          hint: 'IF "S1_Start" AND "S2_Stop" AND "S0_NotHalt" THEN "Betrieb" := TRUE; END_IF; потом IF для выключения.',
          check: {
            machine: H,
            steps: [
              tap(START),
              until(c => taken(c, '2153') >= 3, 30000, 'Коробки должны доезжать до 2153'),
              isOn('H2_Betrieb', 'H2_Betrieb показывает Betrieb'),
              tap('S2_Stop'), wait(100),
              isOff('M_2121', 'Stop останавливает Zulauf')
            ]
          },
          solutionScl: sclBetrieb
        },
        {
          text: 'Теперь все роботы. Верхний уровень получает коробки отдельно: Zulauf 2211-2221 (`M_2211`) и Sorter 2231 с Pusher 2232-2234 (`M_2231`). Для каждой из девяти линий три строки: Pusher, Staustrecke, Pickpoint. Артикулы: 2142 -> 1, 2143 -> 2 ... 2147 -> 6, 2232 -> 7, 2233 -> 8, 2234 -> 9.',
          task: 'Все шесть роботов должны получать коробки: M_2211, M_2231 и по три строки для каждого из девяти Pusher.',
          hint: '"Y_Pusher_2143" := ("Art_2143" = 2) AND NOT "B4122_Stau"; и так же Staustrecke и Pickpoint.',
          check: {
            machine: H,
            steps: [
              tap(START),
              until(c => ['4100', '4200', '4300', '4400', '4500', '4600'].every(id => zelle(c, id).placed >= 1), 90000, 'Каждый из шести роботов должен положить хотя бы одну коробку')
            ]
          },
          solutionScl: sclLanes
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'r10-c1',
      title: 'Роботы 1-3 полностью',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2, ...zulauf],
      text: 'Шесть Pusher 2142-2147, шесть Staustrecken и Pickpoints. Каждый из роботов 1-3 кладёт коробки с обеих своих линий. Ни одной Störung.',
      check: {
        machine: H,
        steps: [
          tap(START),
          until(c => ['4100', '4200', '4300'].every(id => zelle(c, id).placed >= 3), 90000, 'Роботы 1-3 должны положить по 3 коробки')
        ]
      },
      par: 65,
      hint: 'Для каждой линии три сети как в уроке Pusher и Staustrecke.',
      solution: [betrieb, h2, ...zulauf, ...LOW.flatMap(laneNets)]
    },
    {
      id: 'r10-c2',
      title: 'Верхний уровень: роботы 4-6',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2],
      text: 'Верхний уровень со своим Zulauf `M_2211`, Sorter `M_2231` и Pusher 2232, 2233, 2234 (Art. 7, 8, 9). Роботы 4, 5 и 6 должны работать.',
      check: {
        machine: H,
        steps: [
          tap(START),
          until(c => ['4400', '4500', '4600'].every(id => zelle(c, id).placed >= 2), 90000, 'Роботы 4-6 должны положить по 2 коробки')
        ]
      },
      par: 35,
      solution: [betrieb, h2, rung(NO('Betrieb'), [COIL('M_2211')]), rung(NO('Betrieb'), [COIL('M_2231')]), ...TOP.flatMap(laneNets)]
    },
    {
      id: 'r10-c3',
      title: 'Четыре Entstapler',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2],
      text: 'Все четыре Entstapler дают по одной палете к рельсу: 5014, 5024, 5034, 5044.',
      check: {
        machine: H,
        steps: [
          tap(START),
          until(c => ['B5014_Ende', 'B5024_Ende', 'B5034_Ende', 'B5044_Ende'].every(t => c.sig(t)), 12000, 'У каждого Entstapler палета должна стоять у рельса'),
          hold(c => ['5014', '5024', '5034', '5044'].every(x => onConv(c, x).length === 1), 3000, 'На каждой Rollenbahn ровно одна палета')
        ]
      },
      par: 27,
      solution: [betrieb, h2, ...['5013', '5023', '5033', '5043'].flatMap(entstapler)]
    },
    {
      id: 'r10-c4',
      title: 'Wickler 7200',
      machine: H,
      tags: [betriebTag],
      start: [betrieb, h2],
      text: 'Второй Wickler 7200: остановить палету на Wickelpos, обмотать, отпустить дальше.',
      check: {
        machine: H,
        steps: [
          putPallet('7200', { load: 16 }),
          tap(START),
          until(c => !c.sig('B7200_Wickelpos') && onConv(c, '7200', '5221').some(x => x.wrap), 20000, 'Палета должна обмотаться на 7200 и уехать с Wickelpos')
        ]
      },
      par: 15,
      solution: [betrieb, h2, ...wickler('7200')]
    },
    {
      id: 'r10-c5',
      title: 'Вся Halle: смена без Störung',
      machine: H,
      lang: 'SCL',
      tags: HALLE_MERKER,
      startScl: '// Вся Halle 270077. Начни с Betrieb и Zulauf из урока 12\n',
      text: 'Весь цех в SCL: коробки, Pusher, роботы, Entstapler, Transferwagen с выбором Entstapler по типу палеты, Wickler, Logopak, Lift и G1. Stapler должен забрать 3 готовые палеты, ни одной Störung. Типы палет: 4116, 4126, 4526 EURO EPAL (5034); 4216, 4226, 4626 EURO CHEP (5044); 4316, 4326 IND EPAL (5024); 4426 IND CHEP (5014).',
      check: {
        machine: H,
        steps: [
          tap(START),
          until(c => ausgang(c).good >= 3, 300000, 'Stapler должен забрать 3 палеты')
        ]
      },
      par: 170,
      hint: 'Transferwagen удобно писать через CASE "TC_Schritt" OF. Сначала найди Endpunkt, которому нужна палета, запомни его в TC_Auftrag и нужный Entstapler в TC_Quelle.',
      solutionScl: HALLE_BEISPIEL_SCL
    }
  ]
}
