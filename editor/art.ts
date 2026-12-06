// The cartoon's characters and props, drawn here as plain SVG (no third-party artwork).
// Characters stand on (0, 0) and are about 130 units tall; props are centred on (0, 0), about 44 wide.
import type { CastKind, PropName } from './story'

const SKIN = ['#f6d2b8', '#e9b996', '#d39a72', '#f3c9a8']
const HAIR = ['#3b2f2f', '#5a3e2b', '#1f1f24', '#7a4b2a']

export function figure(kind: CastKind, color: string, seed: number): string {
  const shadow = `<ellipse cx="0" cy="2" rx="40" ry="8" fill="rgba(0,0,0,.16)"/>`
  switch (kind) {
    case 'person': {
      const skin = SKIN[seed % SKIN.length]
      const hair = HAIR[seed % HAIR.length]
      const long = seed % 2 === 1
      return `${shadow}
        <path d="M-34,0 Q-36,-58 0,-60 Q36,-58 34,0 Z" fill="${color}"/>
        <path d="M-12,-58 L0,-44 L12,-58" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="3" stroke-linejoin="round"/>
        ${long ? `<path d="M-25,-86 Q-30,-52 -18,-48 L18,-48 Q30,-52 25,-86 Z" fill="${hair}"/>` : ''}
        <circle cx="0" cy="-86" r="25" fill="${skin}"/>
        <path d="M-26,-88 Q-24,-116 0,-114 Q26,-116 26,-88 Q14,-104 -26,-88 Z" fill="${hair}"/>
        <circle class="eye" cx="-8" cy="-86" r="2.8" fill="#222"/><circle class="eye" cx="8" cy="-86" r="2.8" fill="#222"/>
        <circle cx="-15" cy="-77" r="4" fill="#f59e9e" opacity=".5"/><circle cx="15" cy="-77" r="4" fill="#f59e9e" opacity=".5"/>
        <path d="M-7,-75 Q0,-69 7,-75" fill="none" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>`
    }
    case 'system':
      return `${shadow}
        <rect x="-38" y="-118" width="76" height="118" rx="10" fill="#334155"/>
        <rect x="-38" y="-118" width="76" height="118" rx="10" fill="none" stroke="${color}" stroke-width="3"/>
        ${[0, 1, 2]
          .map(
            (i) => `<rect x="-28" y="${-106 + i * 34}" width="56" height="24" rx="5" fill="#1e293b"/>
              <circle class="led" cx="-17" cy="${-94 + i * 34}" r="4" fill="#34d399"/>
              <rect x="-6" y="${-96 + i * 34}" width="26" height="4" rx="2" fill="#64748b"/>`
          )
          .join('')}`
    case 'service':
      return `${shadow}
        <path d="M-46,-30 Q-50,-62 -22,-64 Q-14,-96 16,-88 Q44,-92 44,-60 Q62,-52 50,-30 Z" fill="${color}"/>
        <path d="M-46,-30 Q-50,-62 -22,-64 Q-14,-96 16,-88 Q44,-92 44,-60 Q62,-52 50,-30 Z" fill="rgba(255,255,255,.18)"/>
        <rect x="-6" y="-30" width="12" height="30" fill="#64748b"/>
        <circle class="eye" cx="-10" cy="-60" r="3" fill="#fff"/><circle class="eye" cx="12" cy="-60" r="3" fill="#fff"/>
        <path d="M-6,-50 Q1,-45 8,-50" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`
    case 'bot':
      return `${shadow}
        <rect x="-26" y="-46" width="52" height="46" rx="10" fill="${color}"/>
        <line x1="0" y1="-112" x2="0" y2="-98" stroke="#64748b" stroke-width="4"/>
        <circle class="led" cx="0" cy="-114" r="6" fill="#f59e0b"/>
        <rect x="-34" y="-98" width="68" height="52" rx="14" fill="#e2e8f0" stroke="${color}" stroke-width="3"/>
        <circle class="eye" cx="-13" cy="-72" r="6" fill="#0f172a"/><circle class="eye" cx="13" cy="-72" r="6" fill="#0f172a"/>
        <rect x="-12" y="-59" width="24" height="4" rx="2" fill="#0f172a"/>`
  }
}

const P: Record<PropName, string> = {
  envelope: `<rect x="-22" y="-15" width="44" height="30" rx="4" fill="#fde68a" stroke="#b45309" stroke-width="2.5"/>
    <path d="M-22,-13 L0,4 L22,-13" fill="none" stroke="#b45309" stroke-width="2.5" stroke-linejoin="round"/>`,
  pass: `<rect x="-22" y="-16" width="44" height="32" rx="5" fill="#bfdbfe" stroke="#1d4ed8" stroke-width="2.5"/>
    <circle cx="-9" cy="-2" r="7" fill="#1d4ed8"/><rect x="2" y="-7" width="14" height="4" rx="2" fill="#1d4ed8"/>
    <rect x="2" y="1" width="10" height="4" rx="2" fill="#1d4ed8"/><rect x="-22" y="-16" width="44" height="7" rx="3" fill="#1d4ed8"/>`,
  key: `<circle cx="-10" cy="0" r="10" fill="none" stroke="#ca8a04" stroke-width="5"/>
    <path d="M0,0 L22,0 M14,0 L14,8 M20,0 L20,6" stroke="#ca8a04" stroke-width="5" stroke-linecap="round"/>`,
  gear: `<circle r="13" fill="none" stroke="#64748b" stroke-width="9" stroke-dasharray="6 4.2"/>
    <circle r="11" fill="#94a3b8"/><circle r="5" fill="#f8fafc"/>`,
  database: `<path d="M-18,-14 L-18,14 Q0,24 18,14 L18,-14" fill="#a7f3d0" stroke="#047857" stroke-width="2.5"/>
    <ellipse cx="0" cy="-14" rx="18" ry="7" fill="#d1fae5" stroke="#047857" stroke-width="2.5"/>
    <path d="M-18,0 Q0,10 18,0" fill="none" stroke="#047857" stroke-width="2.5"/>`,
  lock: `<path d="M-10,-4 L-10,-12 Q-10,-22 0,-22 Q10,-22 10,-12 L10,-4" fill="none" stroke="#475569" stroke-width="5"/>
    <rect x="-16" y="-5" width="32" height="24" rx="5" fill="#f59e0b"/><circle cx="0" cy="6" r="3.5" fill="#78350f"/>`,
  bell: `<path d="M-14,8 Q-14,-18 0,-18 Q14,-18 14,8 L18,12 L-18,12 Z" fill="#fbbf24" stroke="#b45309" stroke-width="2.5"/>
    <circle cx="0" cy="16" r="4" fill="#b45309"/>`,
  doc: `<path d="M-15,-20 L8,-20 L16,-12 L16,20 L-15,20 Z" fill="#f8fafc" stroke="#475569" stroke-width="2.5"/>
    <path d="M-9,-8 L10,-8 M-9,0 L10,0 M-9,8 L4,8" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/>`,
  money: `<rect x="-22" y="-13" width="44" height="26" rx="4" fill="#bbf7d0" stroke="#15803d" stroke-width="2.5"/>
    <circle r="8" fill="#15803d"/><text y="4.5" text-anchor="middle" font-size="12" font-weight="700" fill="#bbf7d0">$</text>`,
  video: `<rect x="-22" y="-14" width="32" height="28" rx="5" fill="#fecaca" stroke="#b91c1c" stroke-width="2.5"/>
    <path d="M10,-6 L22,-13 L22,13 L10,6 Z" fill="#b91c1c"/><path d="M-10,-6 L0,0 L-10,6 Z" fill="#b91c1c"/>`,
  chat: `<path d="M-20,-14 Q-20,-20 -14,-20 L14,-20 Q20,-20 20,-14 L20,6 Q20,12 14,12 L-4,12 L-12,20 L-12,12 L-14,12 Q-20,12 -20,6 Z" fill="#86efac" stroke="#15803d" stroke-width="2.5"/>
    <circle cx="-8" cy="-4" r="2.5" fill="#15803d"/><circle cx="0" cy="-4" r="2.5" fill="#15803d"/><circle cx="8" cy="-4" r="2.5" fill="#15803d"/>`,
  clock: `<circle r="19" fill="#f8fafc" stroke="#475569" stroke-width="3"/>
    <path d="M0,0 L0,-11 M0,0 L8,5" stroke="#475569" stroke-width="3" stroke-linecap="round"/>`,
  link: `<rect x="-22" y="-8" width="24" height="16" rx="8" fill="none" stroke="#2563eb" stroke-width="4"/>
    <rect x="-2" y="-8" width="24" height="16" rx="8" fill="none" stroke="#2563eb" stroke-width="4"/>`,
  phone: `<rect x="-13" y="-22" width="26" height="44" rx="5" fill="#1e293b"/><rect x="-10" y="-17" width="20" height="32" rx="2" fill="#7dd3fc"/>
    <circle cx="0" cy="18" r="2" fill="#94a3b8"/>`,
  user: `<circle cx="0" cy="-8" r="9" fill="#a5b4fc" stroke="#4338ca" stroke-width="2.5"/>
    <path d="M-16,18 Q-16,2 0,2 Q16,2 16,18 Z" fill="#a5b4fc" stroke="#4338ca" stroke-width="2.5"/>`,
  tag: `<path d="M-20,-12 L6,-12 L20,0 L6,12 L-20,12 Z" fill="#fbcfe8" stroke="#be185d" stroke-width="2.5"/><circle cx="-11" cy="0" r="3" fill="#be185d"/>`,
  chart: `<rect x="-20" y="-20" width="40" height="40" rx="5" fill="#f8fafc" stroke="#475569" stroke-width="2.5"/>
    <rect x="-13" y="2" width="7" height="12" fill="#60a5fa"/><rect x="-3" y="-6" width="7" height="20" fill="#34d399"/><rect x="7" y="-12" width="7" height="26" fill="#f59e0b"/>`,
  calendar: `<rect x="-19" y="-16" width="38" height="34" rx="5" fill="#f8fafc" stroke="#475569" stroke-width="2.5"/>
    <rect x="-19" y="-16" width="38" height="10" rx="4" fill="#ef4444"/><circle cx="-6" cy="5" r="3" fill="#475569"/><circle cx="6" cy="5" r="3" fill="#475569"/>`,
  gift: `<rect x="-18" y="-6" width="36" height="24" rx="3" fill="#f9a8d4" stroke="#be185d" stroke-width="2.5"/>
    <rect x="-20" y="-14" width="40" height="9" rx="2" fill="#f472b6" stroke="#be185d" stroke-width="2.5"/><rect x="-3" y="-14" width="6" height="32" fill="#be185d"/>`,
  shield: `<path d="M0,-21 L18,-14 L18,0 Q18,14 0,22 Q-18,14 -18,0 L-18,-14 Z" fill="#a7f3d0" stroke="#047857" stroke-width="2.5"/>
    <path d="M-7,0 L-2,6 L8,-6" fill="none" stroke="#047857" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`
}

export const prop = (name: PropName | undefined) => P[name ?? 'gear'] ?? P.gear

export const CHECK = `<circle r="24" fill="#10b981"/><path d="M-11,1 L-3,9 L12,-8" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
export const CROSS = `<circle r="24" fill="#ef4444"/><path d="M-9,-9 L9,9 M9,-9 L-9,9" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`
