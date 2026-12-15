// Filters of the statistics pages – kept while switching between "Beteiligung" and "Strafen".
import type { Period } from './stats.ts';

export const statsFilter = $state<{ period: Period; kinds: 'training' | 'game' | 'both' }>({ period: 'season', kinds: 'training' });
