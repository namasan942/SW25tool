export type UserRole = 'gm' | 'player';

export type UnitSide = 'pc' | 'enemy' | 'neutral';

export type ChatKind = 'text' | 'dice' | 'system';

export interface UserInfo {
  id: string;
  name: string;
  role: UserRole;
}

export interface ChatMessage {
  id: string;
  kind: ChatKind;
  userId?: string;
  userName: string;
  text: string;
  dice?: {
    expression: string;
    rolls: number[];
    total: number;
  };
  createdAt: number;
}

export interface CombatUnit {
  id: string;
  name: string;
  ownerUserId?: string;
  side: UnitSide;
  q: number;
  r: number;
  placed: boolean;
  hp: number;
  hpMax: number;
  mp: number;
  mpMax: number;
  defense: number;
  evasion: number;
  mobility: number;
  mobilityLimited: number;
  mobilityFull: number;
  initiative: number;
  color: string;
  source: 'ytsheet' | 'manual';
  note?: string;
}

export interface CombatState {
  map: { cols: number; rows: number };
  units: CombatUnit[];
  turnOrder: string[];
  activeIndex: number;
}

export interface RoomState {
  roomId: string;
  gmId: string;
  users: UserInfo[];
  chat: ChatMessage[];
  combat: CombatState;
}

export interface DiceResult {
  expression: string;
  rolls: number[];
  total: number;
  text: string;
}
