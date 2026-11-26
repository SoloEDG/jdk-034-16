import type { MoveRecord, Preview } from '../../../shared/types';

export function settle(route: { finish: string }, contacts: MoveRecord['before'], energy: number, preview: Preview) {
  const forceDiagrams = {
    departure: { phase: 'departure' as const, title: '离点力图', balance: preview.support },
    landing: { phase: 'landing' as const, title: '落点力图', balance: preview.landing },
  };
  const record: MoveRecord = {
    ...preview,
    before: { ...contacts },
    energyBefore: energy,
    energyAfter: Math.max(0, energy - preview.cost),
    forceDiagrams,
  };
  Object.defineProperty(record, 'forceDiagram', { value: forceDiagrams, enumerable: false, configurable: true });
  Object.defineProperty(record, 'diagrams', { value: forceDiagrams, enumerable: false, configurable: true });
  const finish = !preview.failure && route.finish === preview.move.target;
  const result = preview.failure ? 'fall' : finish ? 'success' : null;
  return { record, result } as const;
}
