/** Whether a second run confirms a report. Browsers decode photos slightly differently. */
export function agrees(a, b) {
  return a.model === b.model && a.finding === b.finding && Math.abs(a.similarity - b.similarity) <= 0.02
}
