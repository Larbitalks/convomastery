import { useId } from 'react'

/** Colour for an attention level: red when low, amber in the middle, green when high */
export function attentionColor(v: number) {
  if (v < 30) return '#B3261E'
  if (v < 50) return '#D9822B'
  if (v < 70) return '#E0A526'
  if (v < 85) return '#5E9C76'
  return '#3F7D5C'
}
export function attentionWord(v: number) {
  if (v < 15) return 'Not paying attention'
  if (v < 35) return 'Often distracted'
  if (v < 55) return 'Paying some attention'
  if (v < 75) return 'Mostly focused'
  if (v < 95) return 'Very focused'
  return 'Fully focused'
}

function Face({ v, size = 44 }: { v: number; size?: number }) {
  // The mouth curves from a frown to a big smile as attention goes up
  const curve = -10 + (v / 100) * 22
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <circle cx="24" cy="24" r="21" fill={attentionColor(v)} stroke="#3D405B" strokeWidth="2.5" />
      <circle cx="17" cy="20" r="2.8" fill="#3D405B" /><circle cx="31" cy="20" r="2.8" fill="#3D405B" />
      <path d={`M15 31 Q24 ${31 + curve} 33 31`} fill="none" stroke="#3D405B" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  )
}

const MARKS = [0, 25, 50, 75, 100]

/** Class page: the teacher drags to show the student how much attention they paid this class */
export function AttentionSlider({ value, name, onChange }: { value: number | null; name: string; onChange: (v: number) => void }) {
  const id = useId()
  const v = value ?? 50
  const set = value !== null
  return (
    <div className="rounded-2xl border-2 border-line bg-white p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className={set ? '' : 'opacity-40 grayscale'}><Face v={v} /></span>
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="block text-[15px] font-bold text-inksoft">How much attention did {name} pay in this class?</label>
          <p className="text-lg font-extrabold" aria-live="polite">{set ? attentionWord(v) : 'Not rated yet: drag the slider'}</p>
        </div>
        <span className="font-display text-4xl font-extrabold tabular-nums sm:text-5xl" style={{ color: set ? attentionColor(v) : '#B8B4A3' }}>{set ? `${v}%` : '?'}</span>
      </div>
      <div className="relative mt-4">
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-5 -translate-y-1/2 rounded-full bg-gradient-to-r from-[#B3261E] via-[#E0A526] to-[#3F7D5C] opacity-25" />
        <div className="pointer-events-none absolute left-0 top-1/2 h-5 -translate-y-1/2 rounded-full transition-[width] duration-75"
          style={{ width: set ? `${v}%` : 0, background: 'linear-gradient(90deg,#B3261E,#E0A526 50%,#3F7D5C)', backgroundSize: `${v ? (100 / v) * 100 : 100}% 100%` }} />
        <input id={id} type="range" min={0} max={100} step={5} value={v} onChange={(e) => onChange(Number(e.target.value))}
          onClick={(e) => { if (!set) onChange(Number((e.target as HTMLInputElement).value)) }}
          aria-valuetext={set ? `${v} percent, ${attentionWord(v)}` : 'Not rated yet'}
          className={`attention-range relative z-10 w-full ${set ? '' : 'unset'}`} style={{ ['--thumb' as string]: set ? attentionColor(v) : '#B8B4A3' }} />
      </div>
      <div className="mt-1 flex justify-between text-[12px] font-bold text-inksoft">
        {MARKS.map((m) => <button key={m} type="button" className="tabular-nums hover:text-ink" onClick={() => onChange(m)}>{m}%</button>)}
      </div>
    </div>
  )
}

/** A small read-only bar for class history and summaries */
export function AttentionMeter({ value, className = '' }: { value: number; className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span className="text-[13px] font-bold text-inksoft">Attention</span>
      <div className="h-2.5 w-32 overflow-hidden rounded-full bg-board" role="img" aria-label={`Attention ${value} percent`}>
        <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: attentionColor(value) }} />
      </div>
      <span className="text-[13px] font-extrabold tabular-nums" style={{ color: attentionColor(value) }}>{value}%</span>
    </div>
  )
}
