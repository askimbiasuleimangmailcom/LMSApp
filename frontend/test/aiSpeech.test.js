import test from 'node:test'
import assert from 'node:assert/strict'
import { collectFinalSpeechSegments } from '../src/utils/aiSpeech.js'

const speechResult = (transcript, isFinal = true) => Object.assign(
  [{ transcript }],
  { isFinal },
)

test('cumulative speech result lists do not append finalized words twice', () => {
  const first = collectFinalSpeechSegments([speechResult('hello')], 0, 0)
  const replay = collectFinalSpeechSegments([speechResult('hello')], 0, first.processedResultCount)
  const next = collectFinalSpeechSegments(
    [speechResult('hello'), speechResult('world')],
    1,
    replay.processedResultCount,
  )

  assert.deepEqual(first.transcripts, ['hello'])
  assert.deepEqual(replay.transcripts, [])
  assert.deepEqual(next.transcripts, ['world'])
})

test('speech result collection preserves repeated words within a finalized utterance', () => {
  const result = collectFinalSpeechSegments([speechResult('very very clear')], 0, 0)
  assert.deepEqual(result.transcripts, ['very very clear'])
})
