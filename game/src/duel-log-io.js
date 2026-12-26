// Duel log export/import: full JSON round-trip with hash verification.
import { hashDuelLog } from './duel-engine.js';

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.format !== 'botarena-duel/v1') throw new Error('not a botarena-duel/v1 log');
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('log must hold two legs');
  const recomputed = hashDuelLog(log);
  if (log.hash && log.hash !== recomputed) throw new Error(`hash mismatch: file ${log.hash}, recomputed ${recomputed}`);
  log.hash = recomputed;
  return log;
}

export function downloadText(filename, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
