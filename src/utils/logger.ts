import winston from 'winston';

export interface Logger {
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
  debug(msg: string, meta?: Record<string, unknown>): void;
}

export function createLogger(level: string, format: string): Logger {
  const transports: winston.transport[] = [
    new winston.transports.Console({
      format:
        format === 'json'
          ? winston.format.json()
          : winston.format.combine(winston.format.colorize(), winston.format.simple()),
    }),
  ];

  return winston.createLogger({
    level,
    transports,
    defaultMeta: { service: 'codejury' },
  });
}
