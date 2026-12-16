import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { exportBackup } from '../lib/backup.js'
import { Button } from './ui.jsx'

/* Deleting your own account. The server removes the profile, passkeys, workouts and everything
   else it holds for it; this device's copy goes too. The profile name typed back is the
   confirmation, the same check the server makes. Offered from Settings and from the
   "access expired" screen, because leaving must work whatever the account's state. */

function DeleteAccountSheet({ close, onDone }) {
  const user = useStore(s => s.user)
  const S = useStore(s => s.S)
  const deleteAccount = useStore(s => s.deleteAccount)
  const toast = useUI(s => s.toast)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const ok = typed.trim().toLowerCase() === String(user?.name || '').trim().toLowerCase()
  const go = async () => {
    setBusy(true)
    const done = t('Your account has been deleted')   // before the local state (and its language) is cleared
    try { await deleteAccount(typed); close(); onDone?.(); toast(done) }
    catch (e) {
      setBusy(false)
      toast(e.status === 409 && /client/.test(e.message) ? t('Your clients must leave you first, or ask the administrator to detach them.')
        : e.status === 409 ? t('This account cannot be deleted from the app.') : e.message || t('Could not reach the server.'))
    }
  }
  return <>
    <h3>{t('Delete account?')}</h3>
    <div className="small muted" style={{ lineHeight: 1.5, marginBottom: 12 }}>
      {t('Your profile, passkeys, workouts, routines and body data are removed from the server and from this device. This cannot be undone.')}
      {user?.access?.client ? ' ' + t('Your trainer will no longer see you.') : ''}
    </div>
    <Button variant="tinted" icon="download" onClick={() => exportBackup(S)}>{t('Export backup first')}</Button>
    <div style={{ height: 14 }} />
    <div className="small" style={{ marginBottom: 6 }}>{t('Type {0} to confirm', user?.name || '')}</div>
    <input className="input" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
    <div style={{ height: 12 }} />
    <Button variant="danger" disabled={!ok || busy} onClick={go}>{t('Delete account')}</Button>
    <div style={{ height: 6 }} />
    <Button variant="ghost" onClick={close}>{t('Cancel')}</Button>
  </>
}

export const openDeleteAccount = onDone => useUI.getState().openSheet(close => <DeleteAccountSheet close={close} onDone={onDone} />)
