export function normalizePlaceName(value) {
  return value.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function placeShard(value) {
  const initial = normalizePlaceName(value)[0];
  return /^[a-z]$/.test(initial ?? '') ? initial : 'other';
}
