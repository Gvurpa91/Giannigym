// Set types (warm-up, drop set, to failure) as shown in the app. The data rule — what counts as
// work — is isWork in lib/history.js.
import { t } from './i18n.js'

export const typeLetter = tp => tp === 'w' ? t('W (warm-up)') : tp === 'd' ? t('D (drop set)') : tp === 'f' ? t('F (failure)') : ''
export const typeName = tp => tp === 'w' ? t('Warm-up set') : tp === 'd' ? t('Drop set') : tp === 'f' ? t('To failure') : t('Normal set')
export const typeHint = tp => tp === 'w' ? t('Not counted in volume, records or progression.')
  : tp === 'd' ? t('Straight after the set before it: no rest in between.')
    : tp === 'f' ? t('As many good reps as you can.') : t('Counts as a work set.')
