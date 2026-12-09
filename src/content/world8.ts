import { CMP, COIL, CTU, MATH, MOVE, NC, NO, P, PAR, RESET, SER, SET, rung } from '../engine'
import { Etikettierer, Roboter } from '../sim/devices'
import { expect, hold, isOff, on, off, tap, until, wait } from '../game/check'
import type { World } from './types'

const band = on('M1_Band')
const still = off('M1_Band')
const selfHold = (...extra: ReturnType<typeof NO>[]) => rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt'), ...extra), [COIL('M1_Band')], 'Band')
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
  tap('S1_Start'),
  hold(still, 300, 'Пока Not-Halt нажат, Start не запускает Band')
]

export const world8: World = {
  id: 'w8',
  lessons: [
    {
      id: 'w8-l1',
      title: 'Двойное присваивание',
      machine: 'band',
      start: [
        selfHold(),
        rung(NO('B1_Ende'), [COIL('M1_Band')], 'Коллега: Band дальше, чтобы коробка ушла с B1')
      ],
      steps: [
        {
          text: 'В этом мире ты **ищешь ошибки** в чужих программах. На работе так бывает чаще, чем программирование с нуля: машина стоит, программу писал кто-то другой, а исправить надо тебе.\n\nГлавный инструмент: **онлайн-режим**. Запусти CPU и смотри:\n\n- зелёная линия: здесь идёт ток;\n- контакт подсвечен: условие выполнено;\n- клеммы I/Q справа: что видит SPS и что она выдаёт.\n\nИдти лучше **от выхода назад**: выход не включается, значит смотрим его сеть, ищем первое место, где ток обрывается.'
        },
        {
          text: 'Первая типичная ошибка: **двойное присваивание**. Одна и та же катушка стоит в двух сетях. В каждом цикле работает только **последняя**: она перезаписывает результат первой. Онлайн это видно так: первая сеть зелёная до катушки, а выход всё равно 0.\n\nПравило: одна обычная катушка на один выход. Все условия собирают в одну сеть, через ИЛИ.\n\nПример с другими адресами: два условия на `%Q6.0` в одной сети.',
          example: { networks: [rung(PAR(SER(NO('%I6.0'), NO('%I6.1')), NO('%I6.2')), [COIL('%Q6.0')], 'Пример: два условия в одной сети через ИЛИ')] },
          quiz: {
            q: 'Катушка %Q6.0 стоит в сети 2 и в сети 5. Сеть 2 даёт 1, сеть 5 даёт 0. Что на выходе?',
            options: ['1', '0', 'Мигает', 'CPU уходит в STOP'],
            correct: 1,
            explain: 'В конце цикла в образе выходов лежит то, что записала последняя сеть.'
          },
          task: 'Запусти программу коллеги и найди, почему Band не едет после Start. Исправь так, чтобы Start, Stop и Not-Halt работали. Подъехавшая к B1 коробка пусть уезжает как обычно.',
          hint: 'Вторая сеть с M1_Band лишняя: она гасит Band, пока на B1 нет коробки. Удали её.',
          check: { machine: 'band', steps: startStop },
          solution: [selfHold()],
          replaces: true
        }
      ]
    },
    {
      id: 'w8-l2',
      title: 'Öffner в программе',
      machine: 'band',
      start: [rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NC('S2_Stop'), NO('S0_NotHalt')), [COIL('M1_Band')], 'Band')],
      steps: [
        {
          text: 'Кнопка Stop это **Öffner** (размыкающий контакт). Не нажата: цепь замкнута, на входе 1. Нажата: 0. Так делают ради безопасности: оборвался провод, и машина остановится сама.\n\nОтсюда ловушка. Программист видит слово Stop и ставит НЗ-контакт. Но НЗ от входа, на котором в покое 1, никогда не пропустит ток. Band просто не запускается.\n\nОнлайн видно: вход `%I0.1` горит, а контакт в сети не пропускает ток.\n\nПример: Öffner `%I6.3` в ряду пишется **НО-контактом**.',
          example: { networks: [rung(SER(NO('%I6.4'), NO('%I6.3')), [COIL('%Q6.1')], 'Пример: Öffner %I6.3 как НО-контакт')] },
          task: 'Band после Start не едет. Найди ошибку и исправь. Проверь Start, Stop и Not-Halt.',
          hint: 'Посмотри на контакт S2_Stop.',
          check: { machine: 'band', steps: startStop },
          solution: [selfHold()],
          replaces: true
        }
      ]
    },
    {
      id: 'w8-l3',
      title: 'Not-Halt не в той ветке',
      machine: 'band',
      start: [rung(SER(PAR(SER(NO('S1_Start'), NO('S0_NotHalt')), NO('M1_Band')), NO('S2_Stop')), [COIL('M1_Band')], 'Band')],
      steps: [
        {
          text: 'Самая опасная ошибка та, которую не видно при обычной работе. Программа ниже запускает и останавливает Band. Но посмотри, **где** стоит Not-Halt.\n\nВ самоподхвате две ветки: Start и сам выход. Если условие стоит только в ветке Start, оно проверяется лишь в момент запуска. Когда Band уже едет, ток идёт по ветке самоподхвата в обход.\n\nВсё, что должно **останавливать**, ставят **последовательно после** параллельного участка. Тогда ток проходит через это условие всегда.\n\nПример: блокировка `%I6.6` стоит после ветвей, а не в одной из них.',
          example: { networks: [rung(SER(PAR(NO('%I6.5'), NO('%Q6.2')), NO('%I6.6')), [COIL('%Q6.2')], 'Пример: блокировка после ветвей')] },
          task: 'Проверь программу: нажми Start, потом Not-Halt. Исправь так, чтобы Not-Halt останавливал Band всегда.',
          hint: 'Перенеси S0_NotHalt из ветки Start в ряд после ветвей, рядом со Stop.',
          check: { machine: 'band', steps: startStop },
          solution: [selfHold()],
          replaces: true
        }
      ]
    },
    {
      id: 'w8-l4',
      title: 'Неверный адрес',
      machine: 'band',
      start: [rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt'), NC('%I0.5')), [COIL('M1_Band')], 'Band до B1')],
      steps: [
        {
          text: 'Программа должна остановить Band, когда коробка доехала до Lichtschranke B1. Но коробка проезжает мимо.\n\nПроверка по шагам:\n\n1. Датчик срабатывает? Смотри на машине: лампочка у B1 горит, когда коробка перед ним.\n2. Сигнал доходит до SPS? Смотри клеммы I: какой вход загорается.\n3. Программа читает **этот** вход? Смотри адрес у контакта.\n\nЧасто ошибка в одной цифре: в программе `%I0.5`, а датчик подключён на другой вход. Таблица тегов это Stromlaufplan в программе, сверяйся с ней. Лучше писать в контакты имена тегов, а не голые адреса.',
          task: 'Band должен останавливаться, когда коробка у B1_Ende. Найди неверный адрес и исправь.',
          hint: 'Открой вкладку I/O, дождись коробки у B1 и посмотри, какой вход загорелся.',
          check: {
            machine: 'band',
            steps: [
              tap('S1_Start'),
              until(on('B1_Ende'), 8000, 'Коробка должна доехать до B1'),
              wait(60),
              hold(still, 1000, 'Коробка у B1: Band должен стоять')
            ]
          },
          solution: [selfHold(NC('B1_Ende'))],
          replaces: true
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w8-c1',
      title: 'Etikettierer клеит криво',
      machine: 'etikett',
      bug: true,
      tags: ['Schritt1', 'Schritt2', 'Schritt3', 'Schritt4'].map((name, i) => ({ name, type: 'Bool' as const, address: `%M2.${i}`, comment: `Шаг ${i + 1}` })),
      start: [
        rung(PAR(NC('S2_Stop'), NC('S0_NotHalt')), [RESET('Schritt1'), RESET('Schritt2'), RESET('Schritt3'), RESET('Schritt4')], 'Grundstellung'),
        rung(SER(NO('S1_Start'), NC('Schritt2'), NC('Schritt3'), NC('Schritt4')), [SET('Schritt1')], 'Start'),
        rung(SER(NO('Schritt1'), NO('B2_Etikettierplatz')), [SET('Schritt2'), RESET('Schritt1')], 'Коробка под Etikettierer'),
        rung(SER(NO('Schritt2'), NO('S5_Stempel_unten')), [SET('Schritt3'), RESET('Schritt2')], 'Stempel внизу'),
        rung(SER(NO('Schritt3'), NO('S4_Stempel_oben')), [SET('Schritt4')], 'Stempel наверху'),
        rung(SER(NO('Schritt4'), NC('B2_Etikettierplatz')), [SET('Schritt1'), RESET('Schritt4')], 'Коробка ушла'),
        rung(PAR(NO('Schritt1'), NO('Schritt4')), [COIL('M1_Band')], 'Band'),
        rung(PAR(NO('Schritt2'), NO('Schritt3')), [COIL('Y1_Stempel_ab')], 'Stempel ab')
      ],
      text: 'Ночная смена жалуется: первая коробка получает этикетку, потом машина встаёт с Störung. Программу писал коллега. Найди ошибки в цепочке и исправь. Машина должна клеить коробку за коробкой.',
      hint: 'Смотри онлайн, какие шаги горят одновременно. И от каких шагов включается Stempel.',
      par: 30,
      check: {
        machine: 'etikett',
        steps: [
          tap('S1_Start'),
          until(c => c.line.sunk.filter(e => e.item.label === 'ok').length >= 3, 30000, 'Три коробки должны уехать с этикеткой'),
          expect(c => (c.line.devices.find(d => d instanceof Etikettierer) as Etikettierer).labels <= 4, 'Лишние этикетки'),
          tap('S2_Stop'),
          isOff('M1_Band', 'Stop: Band стоит')
        ]
      },
      solution: [
        rung(PAR(NC('S2_Stop'), NC('S0_NotHalt')), [RESET('Schritt1'), RESET('Schritt2'), RESET('Schritt3'), RESET('Schritt4')]),
        rung(SER(NO('S1_Start'), NC('Schritt2'), NC('Schritt3'), NC('Schritt4')), [SET('Schritt1')]),
        rung(SER(NO('Schritt1'), NO('B2_Etikettierplatz')), [SET('Schritt2'), RESET('Schritt1')]),
        rung(SER(NO('Schritt2'), NO('S5_Stempel_unten')), [SET('Schritt3'), RESET('Schritt2')]),
        rung(SER(NO('Schritt3'), NO('S4_Stempel_oben')), [SET('Schritt4'), RESET('Schritt3')]),
        rung(SER(NO('Schritt4'), NC('B2_Etikettierplatz')), [SET('Schritt1'), RESET('Schritt4')]),
        rung(PAR(NO('Schritt1'), NO('Schritt4')), [COIL('M1_Band')]),
        rung(NO('Schritt2'), [COIL('Y1_Stempel_ab')])
      ]
    },
    {
      id: 'w8-c2',
      title: 'Kamera путает Bahnen',
      machine: 'kamera',
      bug: true,
      tags: [
        { name: 'Flanke_B2', type: 'Bool', address: '%M3.0', comment: 'Hilfsmerker фронта B2' },
        { name: 'Ist_gross', type: 'Bool', address: '%M3.1', comment: 'Результат: коробка большая' },
        { name: 'Ist_NIO', type: 'Bool', address: '%M3.2', comment: 'Результат: коробка NIO' }
      ],
      start: [
        selfHold(),
        rung(P('B2_Kamera', 'Flanke_B2'), [SET('K1_Trigger')], 'Снимок'),
        rung(NO('K1_Ergebnis_gueltig'), [RESET('K1_Trigger')], 'Trigger выкл'),
        rung(SER(NO('K1_Ergebnis_gueltig'), NO('K1_Gross')), [SET('Ist_gross')]),
        rung(SER(NO('K1_Ergebnis_gueltig'), NC('K1_Gross')), [RESET('Ist_gross')]),
        rung(SER(NO('K1_Ergebnis_gueltig'), NO('K1_NIO')), [SET('Ist_NIO')]),
        rung(SER(NO('K1_Ergebnis_gueltig'), NO('K1_NIO')), [RESET('Ist_NIO')]),
        rung(NO('Ist_gross'), [COIL('Y3_Ausschleusen')], 'Weiche groß'),
        rung(NO('Ist_NIO'), [COIL('Y2_Weiche_gross')], 'Weiche NIO')
      ],
      text: 'После ремонта сортировка отправляет коробки куда попало, а брак едет к клиенту. В программе две ошибки. Найди и исправь: каждая коробка должна уходить на свою Bahn.',
      hint: 'Сравни теги катушек с подписями сетей. И посмотри, при каком условии сбрасывается Ist_NIO.',
      par: 24,
      check: {
        machine: 'kamera',
        steps: [
          tap('S1_Start'),
          until(c => c.line.sunk.length >= 8 || !c.line.sunk.every(e => e.item.nio ? e.conv === 'nio' : e.conv === (e.item.size === 'L' ? 'gross' : 'klein')), 30000, 'Коробки должны уезжать'),
          expect(c => c.line.sunk.every(e => e.item.nio ? e.conv === 'nio' : e.conv === (e.item.size === 'L' ? 'gross' : 'klein')), 'Коробка ушла не на ту Bahn')
        ]
      },
      solution: [
        selfHold(),
        rung(P('B2_Kamera', 'Flanke_B2'), [SET('K1_Trigger')]),
        rung(NO('K1_Ergebnis_gueltig'), [RESET('K1_Trigger')]),
        rung(SER(NO('K1_Ergebnis_gueltig'), NO('K1_Gross')), [SET('Ist_gross')]),
        rung(SER(NO('K1_Ergebnis_gueltig'), NC('K1_Gross')), [RESET('Ist_gross')]),
        rung(SER(NO('K1_Ergebnis_gueltig'), NO('K1_NIO')), [SET('Ist_NIO')]),
        rung(SER(NO('K1_Ergebnis_gueltig'), NC('K1_NIO')), [RESET('Ist_NIO')]),
        rung(NO('Ist_gross'), [COIL('Y2_Weiche_gross')]),
        rung(NO('Ist_NIO'), [COIL('Y3_Ausschleusen')])
      ]
    },
    {
      id: 'w8-c3',
      title: 'Roboter: Platz 0',
      machine: 'roboter',
      bug: true,
      tags: [
        { name: 'Auto', type: 'Bool', address: '%M4.0', comment: 'Automatik läuft' },
        { name: 'Anzahl', type: 'Int', address: '%MW20', comment: 'Коробок на Palette' }
      ],
      start: [
        rung(SER(PAR(NO('S1_Start'), NO('Auto')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('Auto')], 'Automatik'),
        rung(SER(NO('Auto'), NC('B3_Pickplatz')), [COIL('M1_Band')], 'Band'),
        rung(SER(NO('Auto'), NO('B3_Pickplatz'), NO('R1_Bereit'), NO('B4_Palette_da'), CMP('<', 'Anzahl', '6')), [SET('R1_Start')], 'Roboter Start'),
        rung(NO('R1_Fertig'), [RESET('R1_Start')], 'Roboter fertig'),
        rung(SER(NO('R1_Fertig'), CTU('Z_Platz', '6', 'Y1_Palettenwechsel', 'Anzahl')), [], 'Zähler'),
        rung(NO('R1_Bereit'), [MOVE('Anzahl', 'R1_Platz')], 'Platz'),
        rung(SER(CMP('>=', 'Anzahl', '6'), NO('R1_Bereit')), [COIL('Y1_Palettenwechsel')], 'Wechsel')
      ],
      text: 'Робот при первой же коробке встаёт с ошибкой. Посмотри в Störung, что пишет робот, и найди причину в программе. Исправь: робот должен заполнить Palette и сменить её.',
      hint: 'Какой номер места получает робот для первой коробки? Места нумеруются с 1.',
      par: 30,
      check: {
        machine: 'roboter',
        steps: [
          tap('S1_Start'),
          until(c => (c.line.devices.find(d => d instanceof Roboter) as Roboter).pallets >= 1, 30000, 'Робот должен заполнить и сменить Palette'),
          wait(4000),
          expect(c => (c.line.devices.find(d => d instanceof Roboter) as Roboter).placed >= 7, 'На новую Palette робот должен класть дальше')
        ]
      },
      solution: [
        rung(SER(PAR(NO('S1_Start'), NO('Auto')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('Auto')]),
        rung(SER(NO('Auto'), NC('B3_Pickplatz')), [COIL('M1_Band')]),
        rung(SER(NO('Auto'), NO('B3_Pickplatz'), NO('R1_Bereit'), NO('B4_Palette_da'), CMP('<', 'Anzahl', '6')), [SET('R1_Start')]),
        rung(NO('R1_Fertig'), [RESET('R1_Start')]),
        rung(SER(NO('R1_Fertig'), CTU('Z_Platz', '6', 'Y1_Palettenwechsel', 'Anzahl')), []),
        rung(NO('R1_Bereit'), [MATH('ADD', 'Anzahl', '1', 'R1_Platz')]),
        rung(SER(CMP('>=', 'Anzahl', '6'), NO('R1_Bereit')), [COIL('Y1_Palettenwechsel')])
      ]
    }
  ]
}
