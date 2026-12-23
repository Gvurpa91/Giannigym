import { useUI } from '../store/useUI.js'
export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  const action = useUI(s => s.toastAction)
  return <div id="toast" className={(msg ? 'show' : '') + (action ? ' has-act' : '')} role="status" aria-live="polite">
    <span>{msg}</span>
    {msg && action && <button className="toast-act" onClick={() => { useUI.getState().clearToast(); action.run() }}>{action.label}</button>}
  </div>
}
