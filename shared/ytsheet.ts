import type { CombatUnit, UnitSide } from './types.ts';

type YtSheetJson = Record<string, unknown>;

function num(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

const PC_COLORS = ['#4fc3f7', '#81c784', '#ffb74d', '#ce93d8', '#f48fb1', '#fff176'];
const ENEMY_COLORS = ['#ef5350', '#ff7043', '#ec407a', '#ab47bc'];

function pickColor(side: UnitSide, index: number): string {
  const palette = side === 'enemy' ? ENEMY_COLORS : PC_COLORS;
  return palette[index % palette.length];
}

function isMonster(data: YtSheetJson): boolean {
  if (data.type === 'm' || data.type === 'mons') return true;
  if (data.monsterName) return true;
  // PC sheets expose hpTotal; monster sheets expose status1Hp without stt bases
  return Boolean(data.status1Hp) && data.hpTotal == null && data.sttBaseA == null;
}

export function parseYtsheetToUnit(
  data: YtSheetJson,
  opts: { ownerUserId?: string; colorIndex?: number; id: string },
): CombatUnit {
  const monster = isMonster(data) && !data.hpTotal;
  const side: UnitSide = monster ? 'enemy' : 'pc';
  const colorIndex = opts.colorIndex ?? 0;

  if (monster) {
    const name = str(data.monsterName) || str(data.characterName) || str(data.name) || '魔物';
    const hp = num(data.status1Hp, num(data.hp));
    const mp = num(data.status1Mp, num(data.mp));
    return {
      id: opts.id,
      name,
      ownerUserId: opts.ownerUserId,
      side,
      q: 0,
      r: 0,
      placed: false,
      hp,
      hpMax: hp,
      mp,
      mpMax: mp,
      defense: num(data.status1Defense),
      evasion: num(data.status1Evasion, num(data.status1EvasionFix) - 7),
      mobility: num(data.mobility),
      mobilityLimited: Math.min(3, num(data.mobility, 3)),
      mobilityFull: num(data.mobility) * 3,
      initiative: num(data.initiative),
      color: pickColor(side, colorIndex),
      source: 'ytsheet',
      note: str(data.sheetUrl) || str(data.sheeturl),
    };
  }

  const name = str(data.characterName) || str(data.name) || 'キャラクター';
  const hp = num(data.hpTotal);
  const mp = num(data.mpTotal);
  const mobility = num(data.mobilityTotal);
  const mobilityLimited = num(data.mobilityLimited, Math.min(3, mobility || 3));
  const mobilityFull = num(data.mobilityFull, mobility * 3);

  return {
    id: opts.id,
    name,
    ownerUserId: opts.ownerUserId,
    side: 'pc',
    q: 0,
    r: 0,
    placed: false,
    hp,
    hpMax: hp,
    mp,
    mpMax: mp,
    defense: num(data.defenseTotal1Def),
    evasion: num(data.defenseTotal1Eva),
    mobility,
    mobilityLimited,
    mobilityFull,
    initiative: num(data.initiative) || num(data.mobilityTotal),
    color: pickColor('pc', colorIndex),
    source: 'ytsheet',
    note: str(data.sheetUrl) || str(data.sheeturl) || str(data.playerName),
  };
}

export function parseYtsheetJsonText(text: string): YtSheetJson {
  const data = JSON.parse(text) as YtSheetJson;
  if (!data || typeof data !== 'object') {
    throw new Error('JSONオブジェクトではありません');
  }
  if (data.result && data.result !== 'OK') {
    throw new Error(`ゆとシートエラー: ${String(data.result)}`);
  }
  return data;
}
