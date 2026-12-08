import type { Tone } from '@/components/ui';

/** One meaning per colour, everywhere: grey = not started, blue = in progress, green = done, red = problem, brand = moved on. */
export const QUOTE_TONE: Record<string, Tone> = { draft: 'gray', sent: 'info', accepted: 'ok', rejected: 'bad', converted: 'brand' };
export const DELIVERY_TONE: Record<string, Tone> = { pending: 'gray', in_transit: 'info', delivered: 'ok', cancelled: 'bad' };
