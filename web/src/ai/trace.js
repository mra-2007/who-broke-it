// The AI detective: goes through an order's photos and finds where the change first shows.
import { holderAt } from '../domain.js'

/** The order's photos in time order: `{ leg, photo, claim }`. `leg` is the number of handovers done before it. */
export function photosOf(order, read) {
  const steps = []
  let done = 0
  for (const e of order.history) {
    const claim = e.name === 'DisputeOpened'
    if (!claim && e.name !== 'HandedOver') continue
    const leg = claim ? done : Number(e.args.leg)
    const photo = read(claim ? e.args.evidence : e.args.scan.evidence)?.photo
    if (photo) steps.push({ leg, photo, claim })
    if (!claim) done = leg + 1
  }
  return steps
}

/**
 * Compares every later photo with the first one, and stops at the first change.
 * @returns `{ findings, broke, clean, holders }`: `holders` had the item between the last clean photo
 *          and the first changed one. `broke` is null if no photo shows a change.
 */
export async function trace(steps, compare, onStep = () => {}) {
  const findings = [null]
  for (let i = 1; i < steps.length; i++) {
    onStep(i)
    const report = await compare(steps[0].photo, steps[i].photo)
    findings.push(report)
    if (report.finding !== 'changed' && report.finding !== 'different') continue
    // Unclear photos in between prove nothing, so go back to the last one that was clearly the same.
    const clean = findings.findLastIndex((f, j) => j < i && (j === 0 || f.finding === 'same'))
    // A photo at handover n shows the item while its giver, holderAt(n), still has it.
    const holders = new Set()
    for (let leg = steps[clean].leg + 1; leg < steps[i].leg; leg++) holders.add(holderAt(leg))
    holders.add(holderAt(steps[i].leg))
    return { findings, broke: i, clean, holders: [...holders] }
  }
  return { findings, broke: null, clean: null, holders: [] }
}
