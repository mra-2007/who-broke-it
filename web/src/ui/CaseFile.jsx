import { useState } from 'react'
import { buildCaseFile, openCaseFile } from '../caseFile.js'

export function CaseFile({ order, onOpened }) {
  const [message, setMessage] = useState(null)
  const save = () => {
    const file = buildCaseFile(order)
    if (!file.items.length) return setMessage('There is no evidence for this order on this device yet.')
    const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: `case-${order.id}.json` }).click()
    URL.revokeObjectURL(url)
    setMessage('Saved. It holds the photos and notes, so send it only to the people on this case.')
  }
  const open = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const { good, rejected } = openCaseFile(await file.text(), order)
      setMessage(`${good.length} ${good.length === 1 ? 'item matches' : 'items match'} the chain.${rejected ? ` ${rejected} did not match and ${rejected === 1 ? 'was' : 'were'} left out.` : ''}`)
      if (good.length) onOpened()
    } catch (error) {
      setMessage(error.message)
    }
  }
  return (
    <section className="panel">
      <h2>Case file</h2>
      <p>Take the evidence to a juror's device. Every item is checked against its fingerprint on the chain.</p>
      <div className="row">
        <button onClick={save}>Save case file</button>
        <label className="button">Open case file<input type="file" accept=".json,application/json" onChange={open} /></label>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  )
}
