import type { DiceResult } from './types.ts';

const DICE_RE = /^(\d*)d(\d+)([+-]\d+)?$/i;

export function parseDiceExpression(input: string): { count: number; sides: number; mod: number } | null {
  const trimmed = input.trim().replace(/\s+/g, '');
  const m = trimmed.match(DICE_RE);
  if (!m) return null;
  const count = m[1] === '' ? 1 : Number(m[1]);
  const sides = Number(m[2]);
  const mod = m[3] ? Number(m[3]) : 0;
  if (!Number.isFinite(count) || !Number.isFinite(sides) || count < 1 || count > 100 || sides < 2 || sides > 1000) {
    return null;
  }
  return { count, sides, mod };
}

export function rollDice(expression: string, random: () => number = Math.random): DiceResult | null {
  const parsed = parseDiceExpression(expression);
  if (!parsed) return null;
  const rolls = Array.from({ length: parsed.count }, () => Math.floor(random() * parsed.sides) + 1);
  const sum = rolls.reduce((a, b) => a + b, 0);
  const total = sum + parsed.mod;
  const modText = parsed.mod === 0 ? '' : parsed.mod > 0 ? `+${parsed.mod}` : `${parsed.mod}`;
  const expr = `${parsed.count}d${parsed.sides}${modText}`;
  return {
    expression: expr,
    rolls,
    total,
    text: `${expr} → [${rolls.join(', ')}]${modText} = ${total}`,
  };
}

/** Extract leading dice expression from chat input, e.g. "2d6+5 命中" */
export function extractDiceFromText(text: string): { expression: string; rest: string } | null {
  const trimmed = text.trim();
  const m = trimmed.match(/^(\d*d\d+(?:[+-]\d+)?)(?:\s+(.*))?$/i);
  if (!m) return null;
  if (!parseDiceExpression(m[1])) return null;
  return { expression: m[1], rest: m[2] ?? '' };
}
