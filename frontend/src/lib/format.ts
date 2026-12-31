import type { Camp } from './contracts'

export function campDates(camp: Pick<Camp, 'start_date' | 'end_date'>) {
  // Camp dates are calendar days, not instants in the browser's time zone.
  return [camp.start_date, camp.end_date]
    .map((day) => day.split('-').reverse().join('.'))
    .join(' – ')
}

export function people(count: number) {
  return `${count} ${count === 1 ? 'Person' : 'Personen'}`
}
