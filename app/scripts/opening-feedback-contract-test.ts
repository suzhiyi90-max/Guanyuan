import assert from 'node:assert/strict'
import { readOpeningFailure } from '../src/game/opening-feedback'

let checked = 0
const reading = (reason: string, operation: 'read' | 'create' = 'create') => {
  const result = readOpeningFailure(reason, operation)
  assert.ok(!result.title.includes(reason), `title leaked raw reason: ${reason}`)
  assert.ok(!result.detail.includes(reason), `detail leaked raw reason: ${reason}`)
  assert.ok(result.title.trim().length > 0 && result.detail.trim().length > 8)
  checked += 1
  return result
}

const transientRead = reading('p7b-opening-storage-error', 'read')
assert.equal(transientRead.title, '本地账本暂时无法读取')
assert.equal(transientRead.confirmedNoWrite, false)
assert.match(transientRead.detail, /没有改写或删除任何旧卷/)

const mismatch = reading('p7b-opening-projection-mismatch', 'read')
assert.equal(mismatch.continueReservation, true)
assert.match(mismatch.detail, /不要删除存储或另开一卷/)

const invalidSource = reading('p7b-preview-player-source-invalid')
assert.equal(invalidSource.confirmedNoWrite, true)
assert.match(invalidSource.detail, /未创建 Owner、预约或世界事件/)

const emptyName = reading('p7b-opening-name-empty')
assert.equal(emptyName.confirmedNoWrite, true)

const partialGenesis = reading('owner-player-startup-world-initialization-partial:world-command-timeout')
assert.equal(partialGenesis.confirmedNoWrite, false)
assert.equal(partialGenesis.continueReservation, true)
assert.match(partialGenesis.detail, /可能已有部分创世事实/)

const provenanceConflict = reading('owner-player-startup-world-initialization-rejected:world-person-provenance-conflict:person:test')
assert.equal(provenanceConflict.confirmedNoWrite, false)
assert.equal(provenanceConflict.continueReservation, true)

const committedReadback = reading('p7b-opening-receipt-unavailable')
assert.equal(committedReadback.confirmedNoWrite, false)
assert.match(committedReadback.detail, /勿重复建立或改换身份来源/)

const unknownRead = reading('future-new-read-reason', 'read')
assert.equal(unknownRead.title, '正式开局卷未能检阅')
assert.match(unknownRead.detail, /没有改写或删除任何旧卷/)

const unknownCreate = reading('future-new-create-reason')
assert.equal(unknownCreate.confirmedNoWrite, false)
assert.equal(unknownCreate.continueReservation, true)

console.log(`opening feedback contract passed: ${checked} reason readings preserve fact boundaries without raw-code UI.`)
