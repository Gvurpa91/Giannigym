import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { exportBackup } from '../lib/backup.js'
import { fmtDateY } from '../lib/format.js'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import { confirmLeaveTrainer } from './Trainer.jsx'
import { openDeleteAccount } from '../components/DeleteAccount.jsx'

/* Shown in place of the app when the account's paid time has run out (or an invite opened it
   without any yet). The server refuses everything but reading and exporting the account's own
   data, so this screen offers exactly that, a way to check again after a renewal, and sign out.
   A personal trainer's client is locked by its trainer instead (paused, or the trainer's own
   time ran out past the grace days): it is told to ask the trainer, and may leave the trainer. */

const GRACE_DAYS = 7   // api/access.js TRAINER_GRACE_DAYS

export default function AccessExpired() {
  const user = useStore(s => s.user)
  const S = useStore(s => s.S)
  const setUser = useStore(s => s.setUser)
  const pullState = useStore(s => s.pullState)
  const signOut = useStore(s => s.signOut)
  const toast = useUI(s => s.toast)
  const [busy, setBusy] = useState(false)
  const a = user?.access || {}
  const until = a.until
  const trainer = a.trainerName || t('your trainer')
  // Opened by an invite without any time: it has never been active, so there is nothing to renew.
  const kind = a.client ? (a.reason === 'paused' ? 'paused' : 'trainer') : a.pending || !until ? 'never' : 'expired'
  const title = {
    paused: t('Your trainer has paused your account'),
    trainer: t("Your trainer's access is not active"),
    never: t('Your account is not active yet'),
    expired: t('Your access has expired')
  }[kind]
  // Built only for the case shown: a client has no end date of its own to format.
  const text = {
    paused: () => t('Ask {0} to reactivate it. Your data stays safe.', trainer),
    trainer: () => t('Ask {0} to renew it, or leave your trainer and ask the administrator for access of your own. Your data stays safe.', trainer),
    never: () => t('Ask the administrator to activate it. Your data stays safe.'),
    expired: () => t('It ended on {0}. Ask the administrator to renew it to keep training; your data stays safe.', fmtDateY(until))
  }[kind]()
  // A trainer whose time ran out: its clients still have the grace days.
  const clientsUntil = user?.role === 'trainer' && kind === 'expired' ? Date.parse(until) + GRACE_DAYS * 86400000 : 0

  const recheck = async () => {
    setBusy(true)
    try {
      const me = await api('/api/me')
      setUser(me.user)
      if (me.user.access?.expired) toast(me.user.access.client ? t('Still not active — ask your trainer.') : t('Still not active — ask the administrator to renew it.'))
      else { await pullState(); toast(t('Access renewed — welcome back!')) }
    } catch (e) { toast(t('Could not reach the server.')) }
    setBusy(false)
  }

  return <div className="narrow" style={{ paddingTop: '14vh', textAlign: 'center' }}>
    <div style={{ fontSize: 44, color: 'var(--label-3)', marginBottom: 14, display: 'flex', justifyContent: 'center' }}><Icon name="lock" /></div>
    <h1 style={{ marginBottom: 10 }}>{title}</h1>
    <p className="muted" style={{ lineHeight: 1.5, maxWidth: 420, margin: '0 auto 22px' }}>
      {text}
      {clientsUntil > Date.now() && <><br /><br />{t('Your clients can keep training until {0}.', fmtDateY(new Date(clientsUntil).toISOString()))}</>}
    </p>
    <Button variant="primary" icon="reset" onClick={recheck} disabled={busy}>{t('Check again')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="tinted" icon="download" onClick={() => exportBackup(S)}>{t('Export backup (JSON)')}</Button>
    <div style={{ height: 8 }} />
    {a.client && <><Button variant="danger" onClick={() => confirmLeaveTrainer({ user, setUser, toast })}>{t('Leave trainer')}</Button><div style={{ height: 8 }} /></>}
    <Button variant="ghost" className="dim" icon="signOut" onClick={() => signOut()}>{t('Sign out')}</Button>
    <div style={{ height: 18 }} />
    <button className="wl-link small dim" style={{ background: 'none', border: 0, color: 'var(--red)' }} onClick={() => openDeleteAccount()}>{t('Delete account')}</button>
  </div>
}
