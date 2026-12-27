import { Injectable, LoggerService } from '@nestjs/common';

interface StructuredLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  context?: string;
  message: string;
  meta?: Record<string, unknown>;
}

const SENSITIVE_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]'],
  [/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]'],
  [/\b(password|passwd|secret|accessToken|refreshToken|apiKey|authorization|cookie)\s*([:=])\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1$2[REDACTED]'],
];

export function redactSensitiveText(input: unknown): string {
  let text = String(input ?? '');
  for (const [pattern, replacement] of SENSITIVE_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  return text;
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
      message: redactSensitiveText(message),
    });
  }

  error(message: unknown, trace?: string, context?: string): void {
    this.write({
      timestamp: new Date().toISOString(),
      level: 'error',
      context,
      message: redactSensitiveText(message),
      meta:
        trace && process.env.NODE_ENV !== 'production'
          ? { trace: redactSensitiveText(trace) }
          : undefined,
    });
  }

  warn(message: unknown, context?: string): void {
    this.write({
      timestamp: new Date().toISOString(),
      level: 'warn',
      context,
      message: redactSensitiveText(message),
    });
  }

  debug(message: unknown, context?: string): void {
    if (process.env.NODE_ENV === 'production') return;
    this.write({
      timestamp: new Date().toISOString(),
      level: 'debug',
      context,
      message: redactSensitiveText(message),
    });
  }
}
