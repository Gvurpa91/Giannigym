import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { exportBackup } from '../lib/backup.js'
import { fmtDateY } from '../lib/format.js'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'

/* Shown in place of the app when the account's paid time has run out (or an invite opened it
   without any yet). The server refuses everything but reading and exporting the account's own
   data, so this screen offers exactly that, a way to check again after a renewal, and sign out. */

export default function AccessExpired() {
  const user = useStore(s => s.user)
  const S = useStore(s => s.S)
  const setUser = useStore(s => s.setUser)
  const pullState = useStore(s => s.pullState)
  const signOut = useStore(s => s.signOut)
  const toast = useUI(s => s.toast)
  const [busy, setBusy] = useState(false)
  const until = user?.access?.until
  // Opened by an invite without any time: it has never been active, so there is nothing to renew.
  const neverActive = !!user?.access?.pending || !until

  const recheck = async () => {
    setBusy(true)
    try {
      const me = await api('/api/me')
      setUser(me.user)
      if (me.user.access?.expired) toast(t('Still not active — ask the administrator to renew it.'))
      else { await pullState(); toast(t('Access renewed — welcome back!')) }
    } catch (e) { toast(t('Could not reach the server.')) }
    setBusy(false)
  }

  return <div className="narrow" style={{ paddingTop: '14vh', textAlign: 'center' }}>
    <div style={{ fontSize: 44, color: 'var(--label-3)', marginBottom: 14, display: 'flex', justifyContent: 'center' }}><Icon name="lock" /></div>
    <h1 style={{ marginBottom: 10 }}>{t(neverActive ? 'Your account is not active yet' : 'Your access has expired')}</h1>
    <p className="muted" style={{ lineHeight: 1.5, maxWidth: 420, margin: '0 auto 22px' }}>
      {neverActive
        ? t('Ask the administrator to activate it. Your data stays safe.')
        : t('It ended on {0}. Ask the administrator to renew it to keep training; your data stays safe.', fmtDateY(until))}
    </p>
    <Button variant="primary" icon="reset" onClick={recheck} disabled={busy}>{t('Check again')}</Button>
    <div style={{ height: 8 }} />
    <Button icon="download" onClick={() => exportBackup(S)}>{t('Export backup (JSON)')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" icon="signOut" onClick={() => signOut()}>{t('Sign out')}</Button>
  </div>
}
