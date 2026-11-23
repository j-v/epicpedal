import 'server-only';

import { IntervalsClient } from 'intervals-icu';

function createClient() {
  const apiKey = process.env.INTERVALS_API_KEY;
  if (!apiKey) {
    throw new Error('INTERVALS_API_KEY environment variable is not set');
  }
  return new IntervalsClient({
    apiKey,
    athleteId: process.env.INTERVALS_ATHLETE_ID || '0',
  });
}

export { createClient };
