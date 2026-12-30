/** The range is longer than the history that is kept. */
export const deletedNote = (days) =>
  days ? `Only the last ${days} days have readings, because older ones are deleted.` : null
