// SCL text editor with line numbers, keyword colors, error lines and the online view
// (values of the variables next to the lines that ran in the last cycle, like in TIA Portal).
import { useRef } from 'react'
import type { CompileError, Plc, Project } from '../engine'

const KW = /\b(IF|THEN|ELSIF|ELSE|END_IF|CASE|OF|END_CASE|FOR|TO|BY|DO|END_FOR|WHILE|END_WHILE|REPEAT|UNTIL|END_REPEAT|EXIT|RETURN|AND|OR|XOR|NOT|MOD|TRUE|FALSE|TON|TOF|TP|CTU|CTD)\b/g

function highlight(line: string): string {
  const esc = line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const ci = esc.indexOf('//')
  const code = ci >= 0 ? esc.slice(0, ci) : esc
  const comment = ci >= 0 ? `<i class="s-com">${esc.slice(ci)}</i>` : ''
  return code
    .replace(/("[^"]*")/g, '<b class="s-tag">$1</b>')
    .replace(/(T#[0-9a-z_.]+|%[IQM][BWD]?\d+(?:\.\d)?)/gi, '<b class="s-lit">$1</b>')
    .replace(KW, '<b class="s-kw">$1</b>') + comment
}

const SNIPPETS: [string, string][] = [
  [':=', ' := '], [';', ';\n'], ['"', '""'], ['IF', 'IF  THEN\n  \nEND_IF;\n'], ['ELSE', 'ELSE\n  '], ['AND', ' AND '], ['OR', ' OR '], ['NOT', 'NOT '],
  ['TRUE', 'TRUE'], ['FALSE', 'FALSE'], ['CASE', 'CASE  OF\n  0:\n    ;\nEND_CASE;\n'], ['TON', '"T1".TON(IN := , PT := T#2s);\n'], ['T#', 'T#1s'], ['( )', '()']
]

interface Props {
  project: Project
  source: string
  onChange(src: string): void
  plc: Plc
  online: boolean
  errors: CompileError[]
  blockName?: string
}

export function SclEditor({ project, source, onChange, plc, online, errors, blockName = 'Main' }: Props) {
  const ta = useRef<HTMLTextAreaElement>(null)
  const lines = source.split('\n')
  const errLines = new Map(errors.filter(e => e.line).map(e => [e.line!, e.message]))
  const trace = online ? plc.sclTrace.get(blockName) : undefined
  const insert = (text: string) => {
    const el = ta.current
    if (!el) return
    const a = el.selectionStart
    const b = el.selectionEnd
    const next = source.slice(0, a) + text + source.slice(b)
    onChange(next)
    const caret = a + (text === '""' || text === '()' ? 1 : text.startsWith('IF ') ? 3 : text.startsWith('CASE ') ? 5 : text.length)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(caret, caret) })
  }
  return (
    <div className={`scl${online ? ' online' : ''}`}>
      <div className="scl-head"><span>OB1 "{blockName}"</span><span className="kop-lang">SCL</span></div>
      <div className="scl-body">
        <div className="scl-gutter" aria-hidden>
          {lines.map((_, i) => <div key={i} className={`${errLines.has(i + 1) ? 'err' : ''}${trace?.has(i + 1) ? ' hit' : ''}`}>{i + 1}</div>)}
        </div>
        <div className="scl-code">
          <pre aria-hidden>
            {lines.map((l, i) => (
              <div key={i} className={`${errLines.has(i + 1) ? 'err' : ''}${trace?.has(i + 1) ? ' hit' : ''}`}>
                <span dangerouslySetInnerHTML={{ __html: highlight(l) || ' ' }} />
                {trace?.get(i + 1) ? <em className="scl-val">{trace.get(i + 1)}</em> : null}
              </div>
            ))}
          </pre>
          <textarea ref={ta} value={source} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off"
            rows={lines.length + 1}
            style={{ width: `max(100%, ${Math.max(...lines.map(l => l.length)) + 4}ch)` }}
            onChange={e => onChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Tab') { e.preventDefault(); insert('  ') }
            }} />
        </div>
      </div>
      {errors.length > 0 && !online && <div className="net-err">{errors[0].message}</div>}
      <div className="scl-keys">
        {SNIPPETS.map(([l, t]) => <button key={l} onPointerDown={e => e.preventDefault()} onClick={() => insert(t)}>{l}</button>)}
        {project.tags.map(t => <button key={t.name} className="tag" onPointerDown={e => e.preventDefault()} onClick={() => insert(`"${t.name}"`)}>{t.name}</button>)}
      </div>
    </div>
  )
}
