export const collectFinalSpeechSegments = (results, resultIndex, processedResultCount) => {
  const transcripts = []
  let nextProcessedResultCount = processedResultCount
  const firstResultIndex = Number.isInteger(resultIndex) ? Math.max(0, resultIndex) : 0

  for (let index = firstResultIndex; index < results.length; index += 1) {
    if (index < nextProcessedResultCount || !results[index]?.isFinal) continue
    nextProcessedResultCount = index + 1
    const transcript = results[index][0]?.transcript?.trim()
    if (transcript) transcripts.push(transcript)
  }

  return { transcripts, processedResultCount: nextProcessedResultCount }
}
