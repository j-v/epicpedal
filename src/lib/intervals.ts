import { IntervalsClient } from 'intervals-icu';

const client = new IntervalsClient({
  apiKey: process.env.INTERVALS_API_KEY,
  athleteId: process.env.INTERVALS_ATHLETE_ID || '0',
});

export { client };
