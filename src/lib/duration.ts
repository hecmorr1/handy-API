const UNIT_MS: Record<string, number> = {
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export function parseDurationMs(input: string): number {
  const match = /^(\d+)([smhd])$/.exec(input.trim());
  if (!match) {
    throw new Error(`invalid duration: ${input} (expected e.g. 15m, 7d)`);
  }
  const [, value, unit] = match;
  const factor = UNIT_MS[unit!];
  if (!factor) {
    throw new Error(`invalid duration unit: ${unit}`);
  }
  return Number(value) * factor;
}
