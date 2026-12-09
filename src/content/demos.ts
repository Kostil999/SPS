// Example programs for the sandbox. They show how the engine and the online view work;
// lessons never give a finished answer, these are only for the sandbox.
import { COIL, NC, NO, PAR, SER, rung, type Project } from '../engine'
import type { Plant } from '../sim/plant'

export interface Demo {
  id: string
  title: string
  note: string
  build: (plant: Plant) => Project
}

const tagsOf = (plant: Plant) =>
  [...plant.inputs, ...plant.outputs].map(p => ({ name: p.tag, type: 'Bool' as const, address: p.address, comment: p.label }))

const main = (networks: ReturnType<typeof rung>[]) => [{ name: 'Main', kind: 'OB' as const, number: 1, lang: 'KOP' as const, networks }]

export const DEMOS: Record<string, Demo[]> = {
  lampe: [
    {
      id: 'lampe',
      title: 'Кнопка и лампа',
      note: 'Пока держишь S1, горит H1. S2 включает H2, но только когда S1 не нажата.',
      build: p => ({
        tags: tagsOf(p), dbs: [], instances: [],
        blocks: main([
          rung(NO('S1_Taster'), [COIL('H1_Lampe')], 'Лампа H1 горит, пока нажат S1'),
          rung(SER(NO('S2_Schalter'), NC('S1_Taster')), [COIL('H2_Lampe')], 'H2: S2 включён И S1 не нажат')
        ])
      })
    }
  ],
  band: [
    {
      id: 'band-ok',
      title: 'Band с самоподхватом',
      note: 'Start запускает Band, Stop и Not-Halt останавливают. Попробуй нажать Not-Halt.',
      build: p => ({
        tags: tagsOf(p), dbs: [], instances: [],
        blocks: main([
          rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('M1_Band')], 'Band: пуск с самоподхватом'),
          rung(NC('S0_NotHalt'), [COIL('H1_Stoerung')], 'Störung горит, пока нажат Not-Halt')
        ])
      })
    },
    {
      id: 'band-bug',
      title: 'Band с ошибкой',
      note: 'Здесь забыли Not-Halt. Нажми Not-Halt при работающем Band и посмотри, что будет.',
      build: p => ({
        tags: tagsOf(p), dbs: [], instances: [],
        blocks: main([
          rung(SER(PAR(NO('S1_Start'), NO('M1_Band')), NO('S2_Stop')), [COIL('M1_Band')], 'Band: пуск с самоподхватом')
        ])
      })
    }
  ]
}
