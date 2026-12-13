import { Injectable, LoggerService } from '@nestjs/common';

interface StructuredLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  context?: string;
  message: string;
  meta?: Record<string, unknown>;
}

@Injectable()
export class StructuredLoggerService implements LoggerService {
  private write(entry: StructuredLogEntry): void {
    const line = JSON.stringify(entry);
    if (entry.level === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }

  log(message: unknown, context?: string): void {
    this.write({
      timestamp: new Date().toISOString(),
      level: 'info',
      context,
      message: String(message),
    });
  }

  error(message: unknown, trace?: string, context?: string): void {
    this.write({
      timestamp: new Date().toISOString(),
      level: 'error',
      context,
      message: String(message),
      meta: trace && process.env.NODE_ENV !== 'production' ? { trace } : undefined,
    });
  }

  warn(message: unknown, context?: string): void {
    this.write({
      timestamp: new Date().toISOString(),
      level: 'warn',
      context,
      message: String(message),
    });
  }

  debug(message: unknown, context?: string): void {
    if (process.env.NODE_ENV === 'production') return;
    this.write({
      timestamp: new Date().toISOString(),
      level: 'debug',
      context,
      message: String(message),
    });
  }
}
