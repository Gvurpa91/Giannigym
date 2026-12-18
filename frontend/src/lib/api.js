// Backend + WebAuthn helpers (ported from the vanilla app).
import { t } from './i18n.js'
export const IS_APPLE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
export const IS_ANDROID = /Android/.test(navigator.userAgent)
export const BIO = IS_APPLE ? 'Face ID / Touch ID' : IS_ANDROID ? 'fingerprint or face unlock' : 'your fingerprint, face or PIN'
export const VAULT = IS_APPLE ? 'iCloud Keychain' : IS_ANDROID ? 'Google Password Manager' : 'your password manager'
export const webauthnOK = () => !!(window.PublicKeyCredential && navigator.credentials)

export async function api(path, opts) {
  const r = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts))
  const data = await r.json().catch(() => ({}))
  if (!r.ok) {
    // The account's access ran out while the app was open: flip it to the "access expired" screen.
    if (r.status === 402 && data.code === 'access_expired') {
      import('../store/useStore.js').then(({ useStore }) => {
        const { user, setUser } = useStore.getState()
        if (user && !user.access?.expired) setUser({ ...user, access: { ...(user.access || {}), unlimited: false, expired: true, until: data.until || null, ...(data.reason ? { reason: data.reason } : {}) } })
      }).catch(() => {})
    }
    // Too many sign-in or code attempts from this address (api/rate-limit.js): say so in the user's language.
    const msg = r.status === 429 && data.code === 'rate_limited'
      ? t('Too many attempts. Try again in {0} min.', Math.max(1, Math.ceil((Number(data.retryAfter) || 60) / 60)))
      : data.error || ('HTTP ' + r.status)
    const e = new Error(msg); e.status = r.status; e.data = data; throw e
  }
  return data
}

const bufToB64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const b64uToBuf = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)).buffer

function toCreationOptions(o) {
  o.challenge = b64uToBuf(o.challenge)
  o.user.id = b64uToBuf(o.user.id)
  ;(o.excludeCredentials || []).forEach(c => { c.id = b64uToBuf(c.id) })
  return o
}
function toRequestOptions(o) {
  o.challenge = b64uToBuf(o.challenge)
  ;(o.allowCredentials || []).forEach(c => { c.id = b64uToBuf(c.id) })
  return o
}
function credToJSON(cred) {
  const r = cred.response
  const out = {
    id: cred.id, rawId: bufToB64u(cred.rawId), type: cred.type,
    clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
    authenticatorAttachment: cred.authenticatorAttachment || null,
    response: { clientDataJSON: bufToB64u(r.clientDataJSON) }
  }
  if (r.attestationObject) {
    out.response.attestationObject = bufToB64u(r.attestationObject)
    out.response.transports = r.getTransports ? r.getTransports() : ['internal']
  }
  if (r.authenticatorData) {
    out.response.authenticatorData = bufToB64u(r.authenticatorData)
    out.response.signature = bufToB64u(r.signature)
    out.response.userHandle = r.userHandle ? bufToB64u(r.userHandle) : null
  }
  return out
}
export async function passkeyRegister(name, code) {
  const { cid, options } = await api('/api/register/options', { method: 'POST', body: JSON.stringify({ name, code: code || '' }) })
  const cred = await navigator.credentials.create({ publicKey: toCreationOptions(options) })
  const res = await api('/api/register/verify', { method: 'POST', body: JSON.stringify({ cid, credential: credToJSON(cred) }) })
  return res.user
}
export async function passkeyLogin() {
  const { cid, options } = await api('/api/login/options', { method: 'POST', body: '{}' })
  const cred = await navigator.credentials.get({ publicKey: toRequestOptions(options) })
  const res = await api('/api/login/verify', { method: 'POST', body: JSON.stringify({ cid, credential: credToJSON(cred) }) })
  return res.user
}

// Another passkey on the signed-in account: this device, or a phone through the browser's
// "use a phone" QR code. The passkeys already on the account are excluded, so the same device
// is not registered twice.
export async function passkeyAdd() {
  const { cid, options } = await api('/api/me/passkey/options', { method: 'POST', body: '{}' })
  const cred = await navigator.credentials.create({ publicKey: toCreationOptions(options) })
  return api('/api/me/passkey/verify', { method: 'POST', body: JSON.stringify({ cid, credential: credToJSON(cred) }) })
}

// Recovery with a one-time code: first check it (answers the account's name), then create the
// new passkey. The server then drops the account's old passkeys and every old session.
export const recoverCheck = code => api('/api/recover/options', { method: 'POST', body: JSON.stringify({ code }) })
export async function recoverFinish({ cid, options }) {
  const cred = await navigator.credentials.create({ publicKey: toCreationOptions(options) })
  const res = await api('/api/recover/verify', { method: 'POST', body: JSON.stringify({ cid, credential: credToJSON(cred) }) })
  return res.user
}
