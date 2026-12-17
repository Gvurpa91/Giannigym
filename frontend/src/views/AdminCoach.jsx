import { useEffect, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import Icon from '../components/Icon.jsx'
import { Button, Segmented, Switch, TextField } from '../components/ui.jsx'
import { ta, taNode, relTime as rel } from '../lib/admin-i18n.js'
import { APP_NAME } from '../lib/brand.js'

/* The operator's side of the Coach: is it on, can it reach a model, and what has it been
   doing. Like the rest of the admin dashboard its strings live in lib/admin-i18n.js, outside
   the end-user locale packs.
 *
 * What it never shows: anybody's intake answers, payloads or proposals. An admin can enable
 * the feature and see that jobs ran; they cannot read what their users asked it. */

export default function AdminCoach() {
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const [d, setD] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = () => api('/api/admin/coach').then(setD).catch(e => toast(e.message || ta('Failed to load')))
  useEffect(() => { load() }, [])

  const patch = async body => {
    setBusy(true)
    try { await api('/api/admin/coach/config', { method: 'POST', body: JSON.stringify(body) }); await load() }
    catch (e) { toast(e.message) }
    setBusy(false)
  }
  const test = async () => {
    setBusy(true)
    try {
      const r = await api('/api/admin/coach/test', { method: 'POST', body: '{}' })
      toast(r.ok ? ta('Coach test passed ✅') : ta('Test failed: {0}', r.error || ta('unknown')))
      await load()
    } catch (e) { toast(e.message) }
    setBusy(false)
  }
  const disconnect = async () => {
    setBusy(true)
    try { await api('/api/admin/coach/auth/disconnect', { method: 'POST', body: '{}' }); toast(ta('Disconnected')); await load() }
    catch (e) { toast(e.message) }
    setBusy(false)
  }

  if (!d) return <div className="card"><div className="muted small">{ta('Loading Coach status…')}</div></div>

  if (d.disabledByEnv) return <div className="card">
    <h2 style={{ margin: '0 0 6px' }}>{ta('AI Coach')}</h2>
    <div className="muted small">{taNode('Force-disabled by {0} in the environment. Remove it to configure the Coach here.', <code>COACH_DISABLED</code>)}</div>
  </div>

  const meta = d.providers.find(p => p.id === d.provider) || {}
  const authed = d.auth?.state === 'connected' || d.auth?.state === 'not-required'
  const live = d.enabled && d.runtime.ok && authed

  return <div className="card" style={{ borderColor: live ? 'var(--acc)' : undefined }}>
    <div className="row between" style={{ marginBottom: 8 }}>
      <h2 style={{ margin: 0 }}>{ta('AI Coach')}</h2>
      <Switch label={ta('AI Coach')} checked={!!d.enabled} disabled={busy} onChange={v => patch({ enabled: v })} />
    </div>

    {!d.enabled && <div className="muted small">{ta('Off. Users see no Coach anywhere in the app.')}</div>}

    {d.enabled && <>
      <div className="tiles" style={{ textAlign: 'left', marginBottom: 10 }}>
        <div className="tile"><div className="l">{ta('Runtime')}</div>
          <div className="v" style={{ fontSize: '.9rem', color: d.runtime.ok ? 'var(--green)' : 'var(--red)' }}>{ta(d.runtime.ok ? 'ready' : 'missing')}</div></div>
        <div className="tile"><div className="l">{ta('Credential')}</div>
          <div className="v" style={{ fontSize: '.9rem', color: authed ? 'var(--green)' : 'var(--red)' }}>{authLabel(d.auth)}</div></div>
        <div className="tile"><div className="l">{ta('Jobs today')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{d.jobsToday}</div></div>
        <div className="tile"><div className="l">{ta('Last run')}</div><div className="v" style={{ fontSize: '.85rem' }}>{rel(d.lastSuccess?.at)}</div></div>
      </div>

      {d.runtime.version && <div className="dim small" style={{ marginBottom: 8 }}>{meta.runtime || meta.label} · {d.runtime.version}</div>}
      {!d.runtime.ok && d.runtime.error && <div className="small" style={{ color: 'var(--red)', marginBottom: 8 }}>{d.runtime.error}</div>}

      {/* provider */}
      <h4 className="sec" style={{ marginTop: 4 }}>{ta('Provider')}</h4>
      <div className="row" style={{ flexWrap: 'wrap', gap: 7, marginBottom: 10 }}>
        {d.providers.map(p => <button key={p.id} className={'chip' + (p.id === d.provider ? ' on' : '')}
          disabled={busy} onClick={() => patch({ provider: p.id })}>{p.label}</button>)}
      </div>

      {/* credential */}
      {(meta.setupToken || meta.deviceLogin || meta.apiKey) && <>
        <h4 className="sec">{ta('Credential')}</h4>
        {d.auth?.state === 'connected' ? <>
          <div className="small muted" style={{ marginBottom: 8 }}>
            {d.auth.account ? ta('Connected as {0} via {1} · {2}', d.auth.account, credentialLabel(d.auth.type), rel(d.auth.connectedAt))
              : ta('Connected via {0} · {1}', credentialLabel(d.auth.type), rel(d.auth.connectedAt))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <Button variant="tinted" size="sm" icon="check" disabled={busy} onClick={test}>{ta('Test the Coach')}</Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={disconnect}>{ta('Disconnect')}</Button>
          </div>
        </> : <>
          {d.auth?.state === 'expired' && <div className="small" style={{ color: 'var(--red)', marginBottom: 8 }}>{ta('The stored credential expired — connect again.')}</div>}
          {d.auth?.state === 'replace-required' && <div className="small" style={{ color: 'var(--red)', marginBottom: 8 }}>
            {ta('The old Claude credential is no longer used. Add a Claude Code setup token instead.')}
          </div>}
          {d.auth?.state === 'unreadable' && <div className="small" style={{ color: 'var(--red)', marginBottom: 8 }}>
            {taNode("The stored credential can't be decrypted — this usually means ./data was restored without its {0} file. Connect again.", <code>secret</code>)}
          </div>}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {meta.setupToken && <Button size="sm" variant="primary" icon="key" disabled={busy}
              onClick={() => openSheet(close => <SetupTokenSheet close={close} onDone={load} label={meta.label} />)}>{ta('Add CLI token')}</Button>}
            {meta.deviceLogin && <Button size="sm" variant="primary" icon="key" disabled={busy}
              onClick={() => openSheet(close => <ChatGPTLoginSheet close={close} onDone={load} label={meta.label} />)}>{ta('Sign in with ChatGPT')}</Button>}
            {meta.apiKey && !meta.setupToken && <Button variant="tinted" size="sm" icon="lock" disabled={busy}
              onClick={() => openSheet(close => <ApiKeySheet close={close} onDone={load} label={meta.label} />)}>{ta('Use an API key')}</Button>}
          </div>
        </>}
      </>}

      {/* who may use it */}
      <h4 className="sec">{ta('Who can use it')}</h4>
      <Segmented value={d.audience || 'admin'} onChange={v => patch({ audience: v })}
        options={[{ value: 'admin', label: ta('Only me (admin)') }, { value: 'all', label: ta('Everyone') }]} />
      <div className="dim small" style={{ margin: '6px 0 10px', lineHeight: 1.4 }}>
        {ta((d.audience || 'admin') === 'admin'
          ? 'Users, trainers and clients do not see the Coach anywhere in the app.'
          : 'Every account can turn the Coach on for itself. Each request runs on your provider account.')}</div>

      {/* limits */}
      <h4 className="sec">{ta('Limits')}</h4>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
        <label className="small muted">{ta('Per user / day')}
          <input className="num" type="number" min="0" max="200" defaultValue={d.caps.perProfileDaily} style={{ width: 70, marginLeft: 8 }}
            onBlur={e => patch({ caps: { ...d.caps, perProfileDaily: +e.target.value } })} /></label>
        <label className="small muted">{ta('Whole instance / day')}
          <input className="num" type="number" min="0" max="5000" defaultValue={d.caps.instanceDaily} style={{ width: 70, marginLeft: 8 }}
            onBlur={e => patch({ caps: { ...d.caps, instanceDaily: +e.target.value } })} /></label>
      </div>
      <div className="dim small" style={{ marginBottom: 10 }}>{ta('0 = no limit. Every job is one session on your provider account.')}</div>

      <h4 className="sec">{ta('Model')}</h4>
      <TextField defaultValue={d.model || ''} placeholder={ta('(the provider default)')}
        onBlur={e => e.target.value !== (d.model || '') && patch({ model: e.target.value })} />

      {d.lastError && <>
        <h4 className="sec">{ta('Last failure')}</h4>
        <div className="small" style={{ color: 'var(--red)' }}>{d.lastError.errorClass}{d.lastError.detail ? ' — ' + d.lastError.detail : ''}</div>
        <div className="dim" style={{ fontSize: '.72rem' }}>{rel(d.lastError.at)}</div>
      </>}

      {!!d.recent?.length && <>
        <h4 className="sec">{ta('Recent jobs')}</h4>
        {d.recent.slice(0, 8).map((e, i) => <div key={i} className="row between" style={{ padding: '5px 2px', borderBottom: '1px solid var(--sep)' }}>
          <span className="small">{e.kind}{e.trigger === 'scheduled' ? ' · ' + ta('scheduled') : ''}</span>
          <span className="dim" style={{ fontSize: '.72rem' }}>
            <span style={{ color: e.outcome === 'failed' ? 'var(--red)' : e.outcome === 'ready' ? 'var(--acc)' : undefined }}>{e.outcome}</span>
            {e.ms ? ' · ' + Math.round(e.ms / 1000) + 's' : ''} · {rel(e.at)}
          </span>
        </div>)}
      </>}
    </>}
  </div>
}

const authLabel = a => {
  const k = { connected: 'connected', 'not-required': 'n/a', disconnected: 'needed', expired: 'expired', unreadable: 'unreadable', 'replace-required': 'replace' }[a?.state]
  return k ? ta(k) : '—'
}

const credentialLabel = type => ta({
  'cli-token': 'Claude Code setup token', 'chatgpt-cli': 'ChatGPT CLI login', oauth: 'legacy token', apikey: 'API key'
}[type] || 'credential')

/* ------------------------------- setup token -------------------------------- */

function SetupTokenSheet({ close, onDone, label }) {
  const toast = useUI(s => s.toast)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      const r = await api('/api/admin/coach/auth/setup-token', { method: 'POST', body: JSON.stringify({ token: token.trim() }) })
      setToken('')
      toast(r.test?.ok ? ta('Connected ✅') : ta('Saved, but the test failed: {0}', r.test?.error || ''))
      close(); onDone()
    } catch (e) { toast(e.message); setBusy(false) }
  }

  return <>
    <h3>{ta('Connect {0}', label)}</h3>
    <div className="muted small" style={{ lineHeight: 1.5, marginBottom: 12 }}>
      {taNode("On a trusted computer where you use Claude Code, run {0}, complete its normal browser sign-in, then paste the token it prints here. This app never opens or handles Claude's authorization flow.", <code>claude setup-token</code>)}
    </div>
    <TextField value={token} autoFocus type="password" placeholder={ta('paste setup token')} onChange={e => setToken(e.target.value)} />
    <div style={{ height: 12 }} />
    <Button variant="primary" disabled={busy || !token.trim()} onClick={save}>{ta('Save and test')}</Button>
    <div style={{ height: 8 }} />
  </>
}

/* ----------------------------- ChatGPT device login ----------------------------- */

function ChatGPTLoginSheet({ close, onDone, label }) {
  const toast = useUI(s => s.toast)
  const [login, setLogin] = useState(null)
  const [busy, setBusy] = useState(false)

  const poll = async () => {
    try {
      const next = await api('/api/admin/coach/auth/chatgpt/status')
      setLogin(next)
      if (next.state === 'connected') {
        toast(ta('ChatGPT connected ✅'))
        close(); onDone()
      }
    } catch (e) { setLogin({ state: 'failed', error: e.message }) }
  }

  useEffect(() => {
    if (!['starting', 'pending'].includes(login?.state)) return undefined
    const timer = setInterval(poll, 1500)
    return () => clearInterval(timer)
  }, [login?.state])

  const start = async () => {
    setBusy(true)
    try {
      const next = await api('/api/admin/coach/auth/chatgpt/device', { method: 'POST', body: JSON.stringify({ replace: true }) })
      setLogin(next)
      if (next.state === 'connected') {
        toast(ta('ChatGPT connected ✅'))
        close(); onDone()
      }
    } catch (e) { toast(e.message); setLogin({ state: 'failed', error: e.message }) }
    setBusy(false)
  }

  const waiting = ['starting', 'pending'].includes(login?.state)
  return <>
    <h3>{ta('Connect {0}', label)}</h3>
    <div className="muted small" style={{ lineHeight: 1.5, marginBottom: 12 }}>
      {ta("This starts Codex's official ChatGPT device-code sign-in inside the private Coach runtime. On your iPad or another trusted browser, open the link and enter the one-time code it shows. No API key is used or stored by {0}.", APP_NAME)}
    </div>
    {!waiting && login?.state !== 'connected' && <Button variant="primary" disabled={busy} onClick={start}>{ta('Start device sign-in')}</Button>}
    {waiting && <div className="small muted" style={{ marginBottom: 8 }}>{ta('Waiting for ChatGPT sign-in…')}</div>}
    {login?.instructions && <pre className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: 10, margin: '10px 0', border: '1px solid var(--sep)', borderRadius: 8, background: 'var(--bg)' }}>{login.instructions}</pre>}
    {login?.state === 'failed' && <div className="small" style={{ color: 'var(--red)', marginTop: 10 }}>{login.error || ta('ChatGPT sign-in did not complete. Start it again.')}</div>}
    <div className="dim small" style={{ marginTop: 12, lineHeight: 1.5 }}>
      {ta("Codex stores its refreshable CLI login cache in this server's private Coach volume. It is treated like a password and is never shown in this app.")}
    </div>
    <div style={{ height: 8 }} />
  </>
}

function ApiKeySheet({ close, onDone, label }) {
  const toast = useUI(s => s.toast)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const r = await api('/api/admin/coach/auth/key', { method: 'POST', body: JSON.stringify({ key: key.trim() }) })
      toast(r.test?.ok ? ta('Key saved ✅') : ta('Saved, but the test failed: {0}', r.test?.error || ''))
      close(); onDone()
    } catch (e) { toast(e.message); setBusy(false) }
  }
  return <>
    <h3>{ta('{0} API key', label)}</h3>
    <div className="muted small" style={{ lineHeight: 1.5, marginBottom: 12 }}>
      {ta('Stored encrypted on this server and passed to the provider runtime only while a job runs. It is never shown again and never leaves the server.')}
    </div>
    <TextField value={key} autoFocus type="password" placeholder="sk-…" onChange={e => setKey(e.target.value)} />
    <div style={{ height: 12 }} />
    <Button variant="primary" disabled={busy || !key.trim()} onClick={save}>{ta('Save key')}</Button>
    <div style={{ height: 8 }} />
  </>
}
