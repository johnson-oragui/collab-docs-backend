import * as winston from 'winston';
import 'winston-daily-rotate-file';

const isLocal = process.env.LOCAL === 'true';
if (!process.env.NODE_ENV) throw new Error('Missing NODE_ENV var');

const baseFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
);

const fileFormat = winston.format.combine(baseFormat, winston.format.json());

const consoleFormat = isLocal
  ? winston.format.combine(
      baseFormat,
      winston.format.colorize({ all: true }),
      winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
        const metaStr = Object.keys(meta).length
          ? ` ${JSON.stringify(meta)}`
          : '';
        const stackStr = stack ? `\n${stack}` : '';
        return `${timestamp} [${level}] ${message}${metaStr}${stackStr}`;
      }),
    )
  : winston.format.combine(baseFormat, winston.format.json());

const errorRotateTransport = new winston.transports.DailyRotateFile({
  filename: 'logs/error-%DATE%.log',
  level: 'error',
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '30d',
  watchLog: false,
  format: fileFormat,
});

const appRotateTransport = new winston.transports.DailyRotateFile({
  filename: 'logs/app-%DATE%.log',
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '14d',
  watchLog: false,
  format: fileFormat,
});

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: fileFormat,
  defaultMeta: {
    service: 'collabdocs-api',
    env: process.env.NODE_ENV,
  },
  transports: [
    new winston.transports.Console({
      level: process.env.LOG_LEVEL || 'info',
      format: consoleFormat,
    }),
    appRotateTransport,
    errorRotateTransport,
  ],
  exceptionHandlers: [
    new winston.transports.Console({ format: consoleFormat }),
    new winston.transports.DailyRotateFile({
      filename: 'logs/exceptions-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '20m',
      maxFiles: '30d',
      watchLog: false,
      format: fileFormat,
    }),
  ],
  rejectionHandlers: [
    new winston.transports.Console({ format: consoleFormat }),
    new winston.transports.DailyRotateFile({
      filename: 'logs/rejections-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '20m',
      maxFiles: '30d',
      watchLog: false,
      format: fileFormat,
    }),
  ],
  exitOnError: false,
});
