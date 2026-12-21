import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, dateLocale } from '../lib/i18n.js'
import { lastActivity, resumeIdle, hasLogged } from '../lib/idle.js'
import { finishWorkout, confirmSheet } from '../sheets.jsx'
import { Button } from './ui.jsx'

const when = ms => new Date(ms).toLocaleString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Shown instead of a running clock when the active workout has been idle for hours: save it as
// it was at the last set, carry on without counting the time away, or throw it away.
export default function IdleWorkout({ A, onGone }) {
  const update = useStore(s => s.update)
  const logged = hasLogged(A)
  const last = lastActivity(A)
  const discard = () => confirmSheet({ title: t('Discard workout?'), message: t('The sets you logged in this session will be lost.'), confirmText: t('Discard'), danger: true,
    onConfirm: () => { update(s => { s.active = null }); useUI.getState().stopRest(); onGone?.() } })
  return <div className="card idle-wo" role="alert">
    <h2>{t('Workout left open')}</h2>
    <p className="small">{logged ? t('Started {0}. Last set logged {1}.', when(A.start), when(last)) : t('Started {0}. No sets logged.', when(A.start))}</p>
    <p className="small dim">{t('Finish saves it as it was at the last set. Resume carries on without counting the time away.')}</p>
    <div className="idle-acts">
      {logged && <Button variant="primary" icon="flag" onClick={() => finishWorkout({ end: last })}>{t('Finish and save')}</Button>}
      <Button variant="tinted" icon="play" onClick={() => update(s => { if (s.active) resumeIdle(s.active) })}>{t('Resume')}</Button>
      <Button variant="ghost" className="danger" onClick={discard}>{t('Discard workout')}</Button>
    </div>
  </div>
}
