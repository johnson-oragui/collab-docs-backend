import { StringValue } from '@/jwt-service/jwt.interface';

export const convertToCookieMaxAge = (value: StringValue): number => {
  const match = value.match(/^(\d+(?:\.\d+)?)(s|m|h|d|w|y)?$/);

  if (!match) {
    throw new Error(`Invalid duration value: ${value}`);
  }

  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase() ?? 'ms';

  const multipliers: Record<string, number> = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
    w: 7 * 24 * 60 * 60 * 1000,
    y: 365 * 24 * 60 * 60 * 1000,
  };

  return amount * multipliers[unit];
};
