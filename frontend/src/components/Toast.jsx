import { useUI } from '../store/useUI.js'

// A banner at the top of the screen, under the status bar: the main buttons of every screen
// (Set done, Save, the tab bar) sit at the bottom, and a toast there covered them. With an action
// (Undo) it shows a bar running down for as long as the action is offered; tapping the text
// dismisses it.
export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  const action = useUI(s => s.toastAction)
  const id = useUI(s => s.toastId)
  const ms = useUI(s => s.toastMs)
  const clear = () => useUI.getState().clearToast()
  return <div id="toast" className={(msg ? 'show' : '') + (action ? ' has-act' : '')} role="status" aria-live="polite">
    <span onClick={action ? clear : undefined}>{msg}</span>
    {msg && action && <button className="toast-act" onClick={() => { clear(); action.run() }}>{action.label}</button>}
    {msg && action && <i key={id} className="toast-bar" style={{ animationDuration: ms + 'ms' }} aria-hidden="true" />}
  </div>
}
