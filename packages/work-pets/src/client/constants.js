export const PREF_KEY = 'dsh.work-pets.open'
export const TAB_KIND = 'work-pets-office'
export const PLUGIN_ID = 'dsh-work-pets'
export const NS = 'workPets'

export function formatDuration(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  const minutes = Math.floor(seconds / 60)
  const pad = value => String(value).padStart(2, '0')
  return [Math.floor(minutes / 60), minutes % 60, seconds % 60].map(pad).join(':')
}
