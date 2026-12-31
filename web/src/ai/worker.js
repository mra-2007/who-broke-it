// Runs the photo check off the main thread, so the page stays responsive.
import { createInspector } from './inspect.js'

let ready
self.onmessage = async ({ data: { id, base, before, after } }) => {
  try {
    ready ??= Promise.all([
      fetch(new URL('ai/model.json', base)).then((r) => r.json()),
      fetch(new URL('ai/weights.bin', base)).then((r) => r.arrayBuffer()),
    ]).then(([topology, weights]) => createInspector({ topology, weights }))
    const inspect = await ready
    self.postMessage({ id, report: await inspect(before, after) })
  } catch (error) {
    ready = undefined
    self.postMessage({ id, error: String(error?.message ?? error) })
  }
}
