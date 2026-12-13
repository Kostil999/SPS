// Halle: the second sandbox. The whole Zentrale Palettierung 270077 as one machine.
import { tr } from '../i18n'
import { useMemo, useState } from 'react'
import type { Project } from '../engine'
import { HALLE_BEISPIEL_SCL, HALLE_MERKER } from '../content/halleProgramm'
import { halleKop } from '../content/halleKop'
import { makeMachine } from '../content/machines'
import { startProject } from '../game/projects'
import { go } from './nav'
import { setProgress, useProgress } from './store'
import { Workbench } from './Workbench'

export const HALLE_KEY = (lang: 'KOP' | 'SCL') => `halle:${lang}`

export function halleStart(lang: 'KOP' | 'SCL', example = false): Project {
  return startProject(makeMachine('halle'), {
    lang,
    tags: HALLE_MERKER,
    start: lang === 'KOP' && example ? halleKop() : undefined,
    startScl: lang === 'SCL' ? (example ? HALLE_BEISPIEL_SCL : '// Halle 270077: eigenes Programm\n// Beispiel: "M_2121" := "S1_Start";\n') : undefined
  })
}

export function HalleScreen() {
  const p = useProgress()
  const [lang, setLang] = useState<'KOP' | 'SCL'>('SCL')
  const key = HALLE_KEY(lang)
  const fixed = useMemo(() => new Set(startProject(makeMachine('halle'), {}).tags.map(t => t.name)), [])
  const project: Project = p.code[key] ?? halleStart(lang)
  const save = (x: Project) => setProgress(q => ({ ...q, code: { ...q.code, [key]: x } }))
  const [info, setInfo] = useState(false)
  const top = (
    <section className="lesson-card">
      <div className="lesson-head">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label={tr('Назад')}>‹</button>
        <div>
          <div className="kicker">{tr('Halle · вся линия')}</div>
          <h2>Zentrale Palettierung 270077</h2>
        </div>
      </div>
      <div className="tabs">
        <div className="seg">
          <button className={lang === 'KOP' ? 'on' : ''} onClick={() => setLang('KOP')}>KOP / FUP</button>
          <button className={lang === 'SCL' ? 'on' : ''} onClick={() => setLang('SCL')}>SCL</button>
        </div>
        <button className="ghost" onClick={() => setInfo(!info)}>{info ? tr('Скрыть схему') : tr('Как устроена линия')}</button>
        <button className="ghost" onClick={() => { if (confirm(tr('Заменить программу рабочим примером?'))) save(halleStart(lang, true)) }}>{tr('Пример программы')}</button>
        <button className="ghost" onClick={() => go({ name: 'tia' })}>{tr('Открыть в TIA Portal')}</button>
      </div>
      {info && <HalleInfo />}
    </section>
  )
  return (
    <div className="screen theme-halle">
      <Workbench key={key} machine="halle" project={project} onProject={save} top={top} fixedTags={fixed} wide />
    </div>
  )
}

export function HalleInfo() {
  return (
    <div className="halle-info">
      <p><b>Kartons.</b> {tr('С упаковочной линии коробки приходят на 2111, едут по 2121, 2122 и 2123 (на 2123 Band быстрее, так между коробками появляется Lücke). На 2131 Scanner читает код. Нижний Sorter 2141 с Pusher 2142..2147 раздаёт коробки на Staustrecken роботов 1-3, верхний 2231 с Pusher 2232..2234 на роботов 4-6. Для каждого Pusher есть слово')} <code>Art_xxxx</code>{tr(': какой артикул сейчас перед ним (0 = нет коробки или NIO). Всё, что не ушло в Staustrecke, едет в Überlauf 2152/2153 или 2242.')}</p>
      <p><b>{tr('Роботы.')}</b> {tr('У каждой Staustrecke свой Pickpoint (4114, 4124, ...) и свой артикул. Робот берёт коробку, только когда Pickpoint стоит. На Endpunkt (4116, 4126, ...) стоит палета, после 16 коробок появляется')} <code>Pxxxx_voll</code>.</p>
      <p><b>{tr('Палеты.')}</b> {tr('Entstapler 5013..5043 дают пустые палеты четырёх типов на 5014..5044. Transferwagen 5111 ездит по рельсу: в')} <code>TC_Ziel</code> {tr('пишешь номер станции (например 5034 или 4116), включаешь')} <code>TC_Fahren</code>{tr(', ждёшь')} <code>TC_in_Position</code>{tr(', фронтом')} <code>TC_Aufnehmen</code> {tr('или')} <code>TC_Abgeben</code> {tr('меняешь палеты. Слева 5112 для пустой, справа 5113 для полной. Полную везёшь на Wickler 7100 или 7200, дальше Drehtische, Logopak 5232, Drehtisch 5241 к Lift 5302 и в зону G1 к Stapler на 5307. Палета без плёнки или без этикетки на 5307 даёт Störung.')}</p>
      <p><b>{tr('Совет.')}</b> {tr('Начни с одного участка, например Zulauf и один Pusher. Кнопка Пример программы загружает полностью рабочую программу: в KOP это контакты, катушки, CMP и MOVE, в SCL то же самое текстом. Её можно смотреть онлайн и менять.')}</p>
    </div>
  )
}
