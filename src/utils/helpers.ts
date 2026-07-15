import { v4 as uuidv4 } from 'uuid';

export function generateRequestId(): string {
  return uuidv4();
}

export function sanitizeForLog(value: string, maxLength = 200): string {
  if (value.length <= maxLength) return value;
  return value.substring(0, maxLength) + '...[truncated]';
}

export function elapsed(start: [number, number]): number {
  const diff = process.hrtime(start);
  return Math.round(diff[0] * 1000 + diff[1] / 1e6);
}
