export function formatCreditsStatusMessage(credits: number): string {
  const n = Math.max(0, Math.floor(credits));
  const creditLabel = n === 1 ? "Credit" : "Credits";
  const generationLabel = n === 1 ? "generation" : "generations";
  return `${n} ${creditLabel} ready, ${n} ${generationLabel} left (no account needed).`;
}
