import { io, Socket } from 'socket.io-client';
import type { CombatUnit, RoomState, UserInfo } from '@shared/types';

export type Ack<T = unknown> = (res: { ok: boolean; error?: string } & T) => void;

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io({
      autoConnect: true,
      transports: ['websocket', 'polling'],
    });
  } else if (!socket.connected) {
    socket.connect();
  }
  return socket;
}

export function resetSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export function createRoom(name: string): Promise<{ room: RoomState; user: UserInfo }> {
  return new Promise((resolve, reject) => {
    getSocket().emit('room:create', { name }, (res: { ok: boolean; error?: string; room?: RoomState; user?: UserInfo }) => {
      if (!res?.ok || !res.room || !res.user) reject(new Error(res?.error ?? '作成に失敗'));
      else resolve({ room: res.room, user: res.user });
    });
  });
}

export function joinRoom(roomId: string, name: string): Promise<{ room: RoomState; user: UserInfo }> {
  return new Promise((resolve, reject) => {
    getSocket().emit('room:join', { roomId, name }, (res: { ok: boolean; error?: string; room?: RoomState; user?: UserInfo }) => {
      if (!res?.ok || !res.room || !res.user) reject(new Error(res?.error ?? '参加に失敗'));
      else resolve({ room: res.room, user: res.user });
    });
  });
}

export function sendChat(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    getSocket().emit('chat:send', { text }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) reject(new Error(res?.error ?? '送信失敗'));
      else resolve();
    });
  });
}

export function addUnit(unit: Omit<CombatUnit, 'id'> & { id?: string }): Promise<CombatUnit> {
  return new Promise((resolve, reject) => {
    getSocket().emit('unit:add', { unit }, (res: { ok: boolean; error?: string; unit?: CombatUnit }) => {
      if (!res?.ok || !res.unit) reject(new Error(res?.error ?? '追加失敗'));
      else resolve(res.unit);
    });
  });
}

export function updateUnit(unitId: string, patch: Partial<CombatUnit>): Promise<void> {
  return new Promise((resolve, reject) => {
    getSocket().emit('unit:update', { unitId, patch }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) reject(new Error(res?.error ?? '更新失敗'));
      else resolve();
    });
  });
}

export function removeUnit(unitId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    getSocket().emit('unit:remove', { unitId }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) reject(new Error(res?.error ?? '削除失敗'));
      else resolve();
    });
  });
}

export function nextTurn(): Promise<void> {
  return new Promise((resolve, reject) => {
    getSocket().emit('combat:nextTurn', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) reject(new Error(res?.error ?? '失敗'));
      else resolve();
    });
  });
}
