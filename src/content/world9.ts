import { Etikettierer, Kamera, Palettenplatz } from '../sim/devices'
import { type Ctx, expect, hold, isOff, isOn, off, on, tap, until, wait } from '../game/check'
import type { World } from './types'

const band = on('M1_Band')
const still = off('M1_Band')
const startStop = [
  tap('S1_Start'),
  hold(band, 500, 'После Start Band должен ехать'),
  tap('S2_Stop'),
  wait(40),
  expect(still, 'После Stop Band должен стоять'),
  tap('S1_Start'),
  hold(band, 300, 'Start снова запускает Band'),
  { do: 'press' as const, tag: 'S0_NotHalt' },
  wait(40),
  expect(still, 'Not-Halt: Band должен стоять'),
  { do: 'release' as const, tag: 'S0_NotHalt' }
]
const selfHold = '"M1_Band" := ("S1_Start" OR "M1_Band") AND "S2_Stop" AND "S0_NotHalt";'
const pal = (c: Ctx) => c.line.devices.find(d => d instanceof Palettenplatz) as Palettenplatz
const kam = (c: Ctx) => c.line.devices.find(d => d instanceof Kamera) as Kamera
const sortedOk = (c: Ctx) => c.line.sunk.every(e => e.item.nio ? e.conv === 'nio' : e.conv === (e.item.size === 'L' ? 'gross' : 'klein'))

const chainScl = `// Grundstellung
IF NOT "S2_Stop" OR NOT "S0_NotHalt" THEN
  "Schritt" := 0;
END_IF;
CASE "Schritt" OF
  0: IF "S1_Start" AND "S2_Stop" AND "S0_NotHalt" THEN "Schritt" := 1; END_IF;
  1: IF "B2_Etikettierplatz" THEN "Schritt" := 2; END_IF;
  2: IF "S5_Stempel_unten" THEN "Schritt" := 3; END_IF;
  3: IF "S4_Stempel_oben" THEN "Schritt" := 4; END_IF;
  4: IF NOT "B2_Etikettierplatz" THEN "Schritt" := 1; END_IF;
END_CASE;
"M1_Band" := "Schritt" = 1 OR "Schritt" = 4;
"Y1_Stempel_ab" := "Schritt" = 2;`

export const world9: World = {
  id: 'w9',
  lessons: [
    {
      id: 'w9-l1',
      title: 'SCL: присваивание',
      machine: 'band',
      lang: 'SCL',
      steps: [
        {
          text: '**SCL** это язык SPS, где программу пишут словами, а не рисуют. Логика та же, что в KOP. Длинные расчёты и цепочки шагов в SCL выходят короче.\n\nГлавная строчка в SCL это **записать**:\n\n`"Куда" := что;`\n\n- имена пишут в двойных кавычках;\n- `:=` значит записать (а `=` значит сравнить);\n- в конце строки ставят `;`\n- И = `AND`, ИЛИ = `OR`, НЕ = `NOT`, скобки как в школе.\n\nСамоподхват из KOP в SCL это одна строчка. Ветви становятся `OR` в скобках, контакты друг за другом становятся `AND`.',
          example: { networks: [], scl: '// Пример: насос с самоподхватом\n"P1_Pumpe" := ("S7_Ein" OR "P1_Pumpe") AND "S8_Aus";' },
          task: 'Напиши самоподхват Band одной строкой: Start ИЛИ M1_Band, И S2_Stop, И S0_NotHalt.',
          hint: 'Скопируй форму примера и подставь теги Band.',
          check: { machine: 'band', steps: startStop },
          solutionScl: selfHold
        },
        {
          text: 'Строчки выполняются сверху вниз, как сети в KOP. Можно сразу пользоваться тем, что записал выше.\n\nСравнение `=` даёт TRUE (да) или FALSE (нет), и его тоже можно записать в бит. Пример: `"H5" := "Zaehler" = 3;`',
          task: 'Добавь строку: H2_Betrieb горит, пока M1_Band.',
          hint: 'Одна строка присваивания.',
          check: {
            machine: 'band',
            steps: [tap('S1_Start'), wait(60), isOn('H2_Betrieb', 'Band едет: H2 должна гореть'), tap('S2_Stop'), wait(40), isOff('H2_Betrieb', 'Band стоит: H2 не горит')]
          },
          solutionScl: '"H2_Betrieb" := "M1_Band";'
        }
      ]
    },
    {
      id: 'w9-l2',
      title: 'IF THEN',
      machine: 'band',
      lang: 'SCL',
      steps: [
        {
          text: '**IF** выполняет строчки, только если условие верно. Как если... то... иначе:\n\n```\nIF условие THEN\n  строчки;\nELSIF другое условие THEN\n  строчки;\nELSE\n  строчки;\nEND_IF;\n```\n\nELSIF и ELSE можно не писать. Важно: если условие не выполнено, строчки внутри IF **просто пропускаются**, и бит остаётся каким был. Поэтому `IF ... THEN "X" := TRUE; END_IF;` работает как катушка S, а с FALSE как катушка R.',
          example: { networks: [], scl: '// Пример: Set и Reset через IF\nIF "S7_Ein" THEN\n  "P1_Pumpe" := TRUE;\nEND_IF;\nIF NOT "S8_Aus" OR "B9_Voll" THEN\n  "P1_Pumpe" := FALSE;\nEND_IF;' },
          task: 'Через два IF: S1_Start включает M1_Band. Stop, Not-Halt или коробка на B1_Ende выключают M1_Band.',
          hint: 'Второе условие: NOT "S2_Stop" OR NOT "S0_NotHalt" OR "B1_Ende".',
          check: {
            machine: 'band',
            steps: [
              ...startStop.slice(0, 7),
              until(on('B1_Ende'), 8000, 'Коробка должна доехать до B1'),
              wait(60),
              hold(still, 600, 'Коробка у B1: Band должен стоять')
            ]
          },
          solutionScl: 'IF "S1_Start" THEN\n  "M1_Band" := TRUE;\nEND_IF;\nIF NOT "S2_Stop" OR NOT "S0_NotHalt" OR "B1_Ende" THEN\n  "M1_Band" := FALSE;\nEND_IF;'
        }
      ]
    },
    {
      id: 'w9-l3',
      title: 'Таймер в SCL',
      machine: 'lampe',
      lang: 'SCL',
      steps: [
        {
          text: 'Таймер в SCL запускают так:\n\n`"T_Name".TON(IN := условие, PT := T#2s);`\n\nПотом спрашивают у него ответ: `"T_Name".Q` (досчитал или нет), `"T_Name".ET` (сколько прошло). Таймер с таким именем создаётся сам, как в KOP.\n\nТаймер надо запускать **в каждом круге**, а не внутри IF, который иногда пропускается. Иначе таймер не заметит, что вход пропал.',
          example: { networks: [], scl: '// Пример: вентилятор через 5 секунд после датчика\n"T_Luefter".TON(IN := "B7_Warm", PT := T#5s);\n"M7_Luefter" := "T_Luefter".Q;' },
          task: 'Schalter S3 включён 2 секунды подряд: горит H1_Lampe. Таймер назови T_Lampe.',
          hint: 'Две строки: вызов TON и присваивание его Q лампе.',
          check: {
            machine: 'lampe',
            steps: [
              { do: 'press', tag: 'S3_Schalter' },
              hold(off('H1_Lampe'), 1900, 'H1 загорелась раньше 2 секунд'),
              until(on('H1_Lampe'), 300, 'Через 2 секунды H1 должна гореть'),
              { do: 'release', tag: 'S3_Schalter' },
              wait(60),
              isOff('H1_Lampe', 'Schalter выключен: H1 гаснет')
            ]
          },
          solutionScl: '"T_Lampe".TON(IN := "S3_Schalter", PT := T#2s);\n"H1_Lampe" := "T_Lampe".Q;'
        }
      ]
    },
    {
      id: 'w9-l4',
      title: 'CASE: цепочка шагов',
      machine: 'etikett',
      lang: 'SCL',
      tags: [{ name: 'Schritt', type: 'Int', address: '%MW30', comment: 'Номер шага' }],
      steps: [
        {
          text: 'В SCL цепочку шагов хранят одним числом: `"Schritt"`. 0 это исходное положение, 1 первый шаг и так далее. **CASE** выбирает, что делать, по номеру шага:\n\n```\nCASE "Schritt" OF\n  0: строчки;\n  1: строчки;\nEND_CASE;\n```\n\nПерейти дальше это просто `"Schritt" := 2;` внутри IF. Число одно, поэтому два шага сразу гореть не могут. Ошибку из KOP тут не сделать.\n\nВыходы пишем после CASE сравнением: `"Motor" := "Schritt" = 1 OR "Schritt" = 3;`',
          example: { networks: [], scl: '// Пример: наполнение бака\nIF NOT "S8_Aus" THEN "Schritt" := 0; END_IF;\nCASE "Schritt" OF\n  0: IF "S7_Ein" THEN "Schritt" := 1; END_IF;\n  1: IF "B9_Voll" THEN "Schritt" := 2; END_IF;\n  2: IF NOT "B9_Voll" THEN "Schritt" := 1; END_IF;\nEND_CASE;\n"Y7_Ventil" := "Schritt" = 1;\n"M7_Ruehrer" := "Schritt" = 2;' },
          task: 'Напиши цепочку Etikettierer из мира 5: 0 Grundstellung (Start -> 1), 1 Band до B2, 2 Stempel вниз до S5, 3 Stempel вверх до S4, 4 Band пока B2 занят, потом 1. Stop и Not-Halt дают Schritt 0. Band в шагах 1 и 4, Y1_Stempel_ab в шаге 2.',
          hint: 'Сначала IF для Stop, потом CASE с пятью ветками, потом две строки выходов.',
          check: {
            machine: 'etikett',
            steps: [
              tap('S1_Start'),
              until(c => c.line.sunk.filter(e => e.item.label === 'ok').length >= 3, 30000, 'Три коробки должны уехать с этикеткой'),
              expect(c => c.line.sunk.every(e => e.item.label === 'ok'), 'Коробка уехала без этикетки'),
              tap('S2_Stop'),
              wait(40),
              expect(c => c.read('Schritt') === 0 && !c.sig('M1_Band'), 'Stop: Schritt 0, Band стоит')
            ]
          },
          solutionScl: chainScl
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w9-c1',
      title: 'Palette в SCL',
      machine: 'palette',
      lang: 'SCL',
      tags: [
        { name: 'Auto', type: 'Bool', address: '%M5.1', comment: 'Automatik' },
        { name: 'Flanke_B1', type: 'Bool', address: '%M5.0', comment: 'Прошлое значение B1' },
        { name: 'Anzahl', type: 'Int', address: '%MW30', comment: 'Коробок на Palette' }
      ],
      text: 'Автоматическая укладка без счётчика-блока. Auto: самоподхват от Start, Stop и Not-Halt. Каждую коробку на B1_Ende считай сам: фронт делается так: `IF "B1_Ende" AND NOT "Flanke_B1" THEN ... END_IF;` и после этого `"Flanke_B1" := "B1_Ende";`. При 6 коробках Band стоит и Y1_Palettenwechsel включён. Когда Palette уехала (B2_Palette_da = 0), Anzahl := 0. Новая приехала: Band едет сам. H4_Palette_voll горит, пока идёт смена.',
      hint: 'Band := Auto AND Anzahl < 6 AND B2_Palette_da. Y1 := Anzahl >= 6.',
      par: 9,
      check: {
        machine: 'palette',
        steps: [
          tap('S1_Start'),
          until(c => pal(c).pallets >= 2, 40000, 'Должны уехать две полные Palette'),
          expect(c => pal(c).pallets === 2, 'Palette ушла лишний раз'),
          tap('S2_Stop'),
          wait(40),
          isOff('M1_Band', 'Stop: Band стоит')
        ]
      },
      solutionScl: `"Auto" := ("S1_Start" OR "Auto") AND "S2_Stop" AND "S0_NotHalt";
IF "B1_Ende" AND NOT "Flanke_B1" THEN
  "Anzahl" := "Anzahl" + 1;
END_IF;
"Flanke_B1" := "B1_Ende";
IF NOT "B2_Palette_da" THEN
  "Anzahl" := 0;
END_IF;
"M1_Band" := "Auto" AND "Anzahl" < 6 AND "B2_Palette_da";
"Y1_Palettenwechsel" := "Anzahl" >= 6;
"H4_Palette_voll" := "Anzahl" >= 6 OR NOT "B2_Palette_da";`
    },
    {
      id: 'w9-c2',
      title: 'Kamera в SCL',
      machine: 'kamera',
      lang: 'SCL',
      tags: [
        { name: 'Flanke_B2', type: 'Bool', address: '%M3.0', comment: 'Прошлое значение B2' },
        { name: 'Ist_gross', type: 'Bool', address: '%M3.1', comment: 'Результат: коробка большая' },
        { name: 'Ist_NIO', type: 'Bool', address: '%M3.2', comment: 'Результат: коробка NIO' }
      ],
      text: 'Сортировка из мира 6 в SCL. Band с самоподхватом. Фронт B2_Kamera включает K1_Trigger, K1_Ergebnis_gueltig выключает его и сохраняет K1_Gross и K1_NIO в меркеры. Weichen от меркеров. Восемь коробок на свои Bahnen.',
      hint: 'Внутри IF "K1_Ergebnis_gueltig" три строки: Trigger FALSE и два присваивания меркерам.',
      par: 9,
      check: {
        machine: 'kamera',
        steps: [
          tap('S1_Start'),
          until(c => c.line.sunk.length >= 8 || !sortedOk(c), 30000, 'Коробки должны уезжать'),
          expect(sortedOk, 'Коробка ушла не на ту Bahn'),
          expect(c => kam(c).shots >= 8, 'Kamera должна снимать каждую коробку')
        ]
      },
      solutionScl: `${selfHold}
IF "B2_Kamera" AND NOT "Flanke_B2" THEN
  "K1_Trigger" := TRUE;
END_IF;
"Flanke_B2" := "B2_Kamera";
IF "K1_Ergebnis_gueltig" THEN
  "K1_Trigger" := FALSE;
  "Ist_gross" := "K1_Gross";
  "Ist_NIO" := "K1_NIO";
END_IF;
"Y2_Weiche_gross" := "Ist_gross";
"Y3_Ausschleusen" := "Ist_NIO";`
    },
    {
      id: 'w9-c3',
      title: 'Etikettierer с контролем',
      machine: 'etikett',
      lang: 'SCL',
      tags: [
        { name: 'Schritt', type: 'Int', address: '%MW30', comment: 'Номер шага' },
        { name: 'Stoerung', type: 'Bool', address: '%M5.2', comment: 'Störung Stempel' }
      ],
      text: 'Цепочка Etikettierer в SCL с контролем Stempel: если в шаге 2 Stempel не внизу через 2 секунды, Stoerung := TRUE, Schritt := 0, H1_Stoerung горит. Пока Stoerung, Start не работает. Quittieren S3 сбрасывает Stoerung.',
      hint: 'Таймер вызывай вне CASE: "T_Kontrolle".TON(IN := "Schritt" = 2, PT := T#2s);',
      par: 18,
      check: {
        machine: 'etikett',
        steps: [
          tap('S1_Start'),
          until(c => c.line.sunk.filter(e => e.item.label === 'ok').length >= 1, 15000, 'Сначала цепочка должна нормально клеить'),
          { do: 'fn', f: c => { (c.line.devices.find(d => d instanceof Etikettierer) as Etikettierer).stuck = true; return null } },
          until(on('Y1_Stempel_ab'), 8000, 'Следующая коробка должна дойти до Etikettierer'),
          hold(off('H1_Stoerung'), 1700, 'Störung раньше 2 секунд'),
          until(on('H1_Stoerung'), 600, 'Stempel застрял на 2 с, H1 должна гореть'),
          wait(60),
          expect(c => c.read('Schritt') === 0 && !c.sig('Y1_Stempel_ab'), 'При Störung Schritt 0, Stempel вверх'),
          tap('S1_Start'),
          wait(60),
          expect(c => c.read('Schritt') === 0, 'Пока Störung, Start не должен запускать цепочку'),
          { do: 'fn', f: c => { (c.line.devices.find(d => d instanceof Etikettierer) as Etikettierer).stuck = false; return null } },
          tap('S3_Quittieren'),
          isOff('H1_Stoerung', 'Quittieren сбрасывает Störung')
        ]
      },
      solutionScl: `IF NOT "S2_Stop" OR NOT "S0_NotHalt" OR "Stoerung" THEN
  "Schritt" := 0;
END_IF;
CASE "Schritt" OF
  0: IF "S1_Start" AND "S2_Stop" AND "S0_NotHalt" AND NOT "Stoerung" THEN "Schritt" := 1; END_IF;
  1: IF "B2_Etikettierplatz" THEN "Schritt" := 2; END_IF;
  2: IF "S5_Stempel_unten" THEN "Schritt" := 3; END_IF;
  3: IF "S4_Stempel_oben" THEN "Schritt" := 4; END_IF;
  4: IF NOT "B2_Etikettierplatz" THEN "Schritt" := 1; END_IF;
END_CASE;
"T_Kontrolle".TON(IN := "Schritt" = 2, PT := T#2s);
IF "T_Kontrolle".Q THEN
  "Stoerung" := TRUE;
  "Schritt" := 0;
END_IF;
IF "S3_Quittieren" THEN
  "Stoerung" := FALSE;
END_IF;
"H1_Stoerung" := "Stoerung";
"M1_Band" := "Schritt" = 1 OR "Schritt" = 4;
"Y1_Stempel_ab" := "Schritt" = 2;`
    }
  ]
}
