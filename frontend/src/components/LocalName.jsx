import { localName } from '../lib/i18n.js'

// The exercise's name in the app language, as a second line under the English title.
// Renders nothing when there is none (English, a language without names, a custom exercise).
export default function LocalName({ id, as: Tag = 'div', className = 'ss', style }) {
  const n = localName(id)
  return n ? <Tag className={className + ' exloc'} style={style}>{n}</Tag> : null
}
