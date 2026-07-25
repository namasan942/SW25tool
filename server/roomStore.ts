import { randomBytes } from 'node:crypto';
import type { ChatMessage, CombatUnit, RoomState, UserInfo, UserRole } from '../shared/types.ts';

const CHAT_LIMIT = 200;

function newId(bytes = 8): string {
  return randomBytes(bytes).toString('hex');
}

function createRoomId(): string {
  return randomBytes(3).toString('hex').toUpperCase();
}

export function createEmptyRoom(gm: UserInfo): RoomState {
  return {
    roomId: createRoomId(),
    gmId: gm.id,
    users: [gm],
    chat: [
      {
        id: newId(4),
        kind: 'system',
        userName: 'SYSTEM',
        text: `${gm.name} がルームを作成しました`,
        createdAt: Date.now(),
      },
    ],
    combat: {
      map: { cols: 20, rows: 15 },
      units: [],
      turnOrder: [],
      activeIndex: 0,
    },
  };
}

export class RoomStore {
  private rooms = new Map<string, RoomState>();
  private socketRoom = new Map<string, string>();

  get(roomId: string): RoomState | undefined {
    return this.rooms.get(roomId);
  }

  getRoomIdBySocket(socketId: string): string | undefined {
    return this.socketRoom.get(socketId);
  }

  create(userName: string, socketId: string): { room: RoomState; user: UserInfo } {
    const user: UserInfo = { id: newId(6), name: userName.trim() || 'GM', role: 'gm' };
    const room = createEmptyRoom(user);
    this.rooms.set(room.roomId, room);
    this.socketRoom.set(socketId, room.roomId);
    return { room, user };
  }

  join(roomId: string, userName: string, socketId: string): { room: RoomState; user: UserInfo } | { error: string } {
    const room = this.rooms.get(roomId.toUpperCase());
    if (!room) return { error: 'ルームが見つかりません' };
    const user: UserInfo = {
      id: newId(6),
      name: userName.trim() || 'プレイヤー',
      role: 'player',
    };
    room.users.push(user);
    this.socketRoom.set(socketId, room.roomId);
    this.pushChat(room, {
      kind: 'system',
      userName: 'SYSTEM',
      text: `${user.name} が参加しました`,
    });
    return { room, user };
  }

  leave(socketId: string): { room: RoomState; userName: string } | null {
    const roomId = this.socketRoom.get(socketId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    this.socketRoom.delete(socketId);
    if (!room) return null;

    // Find user by scanning — we keep socket→user via a side map
    return { room, userName: '' };
  }

  bindUser(socketId: string, roomId: string): void {
    this.socketRoom.set(socketId, roomId);
  }

  removeUser(roomId: string, userId: string): RoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const user = room.users.find((u) => u.id === userId);
    room.users = room.users.filter((u) => u.id !== userId);
    if (user) {
      this.pushChat(room, {
        kind: 'system',
        userName: 'SYSTEM',
        text: `${user.name} が退出しました`,
      });
    }
    if (room.users.length === 0) {
      this.rooms.delete(roomId);
      return null;
    }
    if (room.gmId === userId) {
      const nextGm = room.users[0];
      nextGm.role = 'gm';
      room.gmId = nextGm.id;
      this.pushChat(room, {
        kind: 'system',
        userName: 'SYSTEM',
        text: `${nextGm.name} が新しいGMになりました`,
      });
    }
    return room;
  }

  pushChat(
    room: RoomState,
    msg: Omit<ChatMessage, 'id' | 'createdAt'> & { id?: string; createdAt?: number },
  ): ChatMessage {
    const full: ChatMessage = {
      id: msg.id ?? newId(4),
      createdAt: msg.createdAt ?? Date.now(),
      kind: msg.kind,
      userId: msg.userId,
      userName: msg.userName,
      text: msg.text,
      dice: msg.dice,
    };
    room.chat.push(full);
    if (room.chat.length > CHAT_LIMIT) {
      room.chat.splice(0, room.chat.length - CHAT_LIMIT);
    }
    return full;
  }

  getUser(room: RoomState, userId: string): UserInfo | undefined {
    return room.users.find((u) => u.id === userId);
  }

  isGm(room: RoomState, userId: string): boolean {
    return room.gmId === userId;
  }

  canControlUnit(room: RoomState, userId: string, unit: CombatUnit): boolean {
    if (this.isGm(room, userId)) return true;
    return unit.ownerUserId === userId;
  }

  addUnit(room: RoomState, unit: CombatUnit): void {
    room.combat.units.push(unit);
    if (!room.combat.turnOrder.includes(unit.id)) {
      room.combat.turnOrder.push(unit.id);
    }
  }

  updateUnit(room: RoomState, unitId: string, patch: Partial<CombatUnit>): CombatUnit | null {
    const unit = room.combat.units.find((u) => u.id === unitId);
    if (!unit) return null;
    Object.assign(unit, patch);
    return unit;
  }

  removeUnit(room: RoomState, unitId: string): boolean {
    const before = room.combat.units.length;
    room.combat.units = room.combat.units.filter((u) => u.id !== unitId);
    room.combat.turnOrder = room.combat.turnOrder.filter((id) => id !== unitId);
    if (room.combat.activeIndex >= room.combat.turnOrder.length) {
      room.combat.activeIndex = 0;
    }
    return room.combat.units.length < before;
  }

  setTurnOrder(room: RoomState, order: string[]): void {
    const ids = new Set(room.combat.units.map((u) => u.id));
    room.combat.turnOrder = order.filter((id) => ids.has(id));
    for (const id of ids) {
      if (!room.combat.turnOrder.includes(id)) room.combat.turnOrder.push(id);
    }
    room.combat.activeIndex = Math.min(room.combat.activeIndex, Math.max(0, room.combat.turnOrder.length - 1));
  }

  advanceTurn(room: RoomState): void {
    if (room.combat.turnOrder.length === 0) return;
    room.combat.activeIndex = (room.combat.activeIndex + 1) % room.combat.turnOrder.length;
  }

  sortTurnByInitiative(room: RoomState): void {
    const byId = new Map(room.combat.units.map((u) => [u.id, u]));
    room.combat.turnOrder = [...room.combat.units]
      .sort((a, b) => b.initiative - a.initiative || a.name.localeCompare(b.name, 'ja'))
      .map((u) => u.id);
    // keep only existing
    room.combat.turnOrder = room.combat.turnOrder.filter((id) => byId.has(id));
    room.combat.activeIndex = 0;
  }
}

export type { UserRole };
