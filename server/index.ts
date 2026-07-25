import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { extractDiceFromText, rollDice } from '../shared/dice.ts';
import type { CombatUnit, RoomState } from '../shared/types.ts';
import { RoomStore } from './roomStore.ts';
import { ytsheetProxyHandler } from './ytsheetProxy.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/ytsheet', ytsheetProxyHandler);

if (isProd) {
  const dist = path.resolve(__dirname, '../dist');
  app.use(express.static(dist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(dist, 'index.html'));
  });
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' },
});

const store = new RoomStore();
const socketUser = new Map<string, { roomId: string; userId: string }>();

function emitState(room: RoomState): void {
  io.to(room.roomId).emit('room:state', room);
}

function newUnitId(): string {
  return randomBytes(6).toString('hex');
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload: { name?: string }, ack?: (res: unknown) => void) => {
    const { room, user } = store.create(payload?.name ?? 'GM', socket.id);
    socket.join(room.roomId);
    socketUser.set(socket.id, { roomId: room.roomId, userId: user.id });
    ack?.({ ok: true, room, user });
  });

  socket.on('room:join', (payload: { roomId?: string; name?: string }, ack?: (res: unknown) => void) => {
    const roomId = String(payload?.roomId ?? '').trim();
    if (!roomId) {
      ack?.({ ok: false, error: 'ルームIDを入力してください' });
      return;
    }
    const result = store.join(roomId, payload?.name ?? 'プレイヤー', socket.id);
    if ('error' in result) {
      ack?.({ ok: false, error: result.error });
      return;
    }
    socket.join(result.room.roomId);
    socketUser.set(socket.id, { roomId: result.room.roomId, userId: result.user.id });
    emitState(result.room);
    ack?.({ ok: true, room: result.room, user: result.user });
  });

  socket.on('chat:send', (payload: { text?: string }, ack?: (res: unknown) => void) => {
    const ctx = socketUser.get(socket.id);
    if (!ctx) return ack?.({ ok: false, error: '未参加です' });
    const room = store.get(ctx.roomId);
    if (!room) return ack?.({ ok: false, error: 'ルームがありません' });
    const user = store.getUser(room, ctx.userId);
    if (!user) return ack?.({ ok: false, error: 'ユーザー不明' });

    const text = String(payload?.text ?? '').trim();
    if (!text) return ack?.({ ok: false, error: '空メッセージです' });

    const dicePart = extractDiceFromText(text);
    if (dicePart) {
      const result = rollDice(dicePart.expression);
      if (!result) return ack?.({ ok: false, error: 'ダイス式が不正です' });
      const label = dicePart.rest ? ` ${dicePart.rest}` : '';
      store.pushChat(room, {
        kind: 'dice',
        userId: user.id,
        userName: user.name,
        text: `${result.text}${label}`,
        dice: {
          expression: result.expression,
          rolls: result.rolls,
          total: result.total,
        },
      });
    } else {
      store.pushChat(room, {
        kind: 'text',
        userId: user.id,
        userName: user.name,
        text,
      });
    }
    emitState(room);
    ack?.({ ok: true });
  });

  socket.on('unit:add', (payload: { unit?: Omit<CombatUnit, 'id'> & { id?: string } }, ack?: (res: unknown) => void) => {
    const ctx = socketUser.get(socket.id);
    if (!ctx) return ack?.({ ok: false, error: '未参加です' });
    const room = store.get(ctx.roomId);
    if (!room) return ack?.({ ok: false, error: 'ルームがありません' });
    const user = store.getUser(room, ctx.userId);
    if (!user) return ack?.({ ok: false, error: 'ユーザー不明' });
    if (!payload?.unit) return ack?.({ ok: false, error: 'unit が必要です' });

    const unit: CombatUnit = {
      ...payload.unit,
      id: payload.unit.id ?? newUnitId(),
      ownerUserId: payload.unit.ownerUserId ?? (payload.unit.side === 'pc' ? user.id : undefined),
    };

    if (unit.side === 'enemy' && !store.isGm(room, user.id)) {
      return ack?.({ ok: false, error: '敵の追加はGMのみです' });
    }

    store.addUnit(room, unit);
    store.pushChat(room, {
      kind: 'system',
      userName: 'SYSTEM',
      text: `${user.name} が「${unit.name}」を追加しました`,
    });
    emitState(room);
    ack?.({ ok: true, unit });
  });

  socket.on(
    'unit:update',
    (payload: { unitId?: string; patch?: Partial<CombatUnit> }, ack?: (res: unknown) => void) => {
      const ctx = socketUser.get(socket.id);
      if (!ctx) return ack?.({ ok: false, error: '未参加です' });
      const room = store.get(ctx.roomId);
      if (!room) return ack?.({ ok: false, error: 'ルームがありません' });
      const user = store.getUser(room, ctx.userId);
      if (!user || !payload?.unitId || !payload.patch) return ack?.({ ok: false, error: '不正なリクエスト' });

      const existing = room.combat.units.find((u) => u.id === payload.unitId);
      if (!existing) return ack?.({ ok: false, error: 'ユニットがありません' });
      if (!store.canControlUnit(room, user.id, existing)) {
        return ack?.({ ok: false, error: 'このユニットを操作できません' });
      }

      // Players cannot change ownership / side freely
      const patch = { ...payload.patch };
      if (!store.isGm(room, user.id)) {
        delete patch.side;
        delete patch.ownerUserId;
      }

      const updated = store.updateUnit(room, payload.unitId, patch);
      emitState(room);
      ack?.({ ok: true, unit: updated });
    },
  );

  socket.on('unit:remove', (payload: { unitId?: string }, ack?: (res: unknown) => void) => {
    const ctx = socketUser.get(socket.id);
    if (!ctx) return ack?.({ ok: false, error: '未参加です' });
    const room = store.get(ctx.roomId);
    if (!room) return ack?.({ ok: false, error: 'ルームがありません' });
    const user = store.getUser(room, ctx.userId);
    if (!user || !payload?.unitId) return ack?.({ ok: false, error: '不正なリクエスト' });
    const existing = room.combat.units.find((u) => u.id === payload.unitId);
    if (!existing) return ack?.({ ok: false, error: 'ユニットがありません' });
    if (!store.isGm(room, user.id) && existing.ownerUserId !== user.id) {
      return ack?.({ ok: false, error: '削除できません' });
    }
    store.removeUnit(room, payload.unitId);
    emitState(room);
    ack?.({ ok: true });
  });

  socket.on('combat:sortInitiative', (_payload, ack?: (res: unknown) => void) => {
    const ctx = socketUser.get(socket.id);
    if (!ctx) return ack?.({ ok: false, error: '未参加です' });
    const room = store.get(ctx.roomId);
    if (!room) return ack?.({ ok: false, error: 'ルームがありません' });
    if (!store.isGm(room, ctx.userId)) return ack?.({ ok: false, error: 'GMのみ' });
    store.sortTurnByInitiative(room);
    emitState(room);
    ack?.({ ok: true });
  });

  socket.on('combat:nextTurn', (_payload, ack?: (res: unknown) => void) => {
    const ctx = socketUser.get(socket.id);
    if (!ctx) return ack?.({ ok: false, error: '未参加です' });
    const room = store.get(ctx.roomId);
    if (!room) return ack?.({ ok: false, error: 'ルームがありません' });
    if (!store.isGm(room, ctx.userId)) return ack?.({ ok: false, error: 'GMのみ' });
    store.advanceTurn(room);
    const activeId = room.combat.turnOrder[room.combat.activeIndex];
    const active = room.combat.units.find((u) => u.id === activeId);
    if (active) {
      store.pushChat(room, {
        kind: 'system',
        userName: 'SYSTEM',
        text: `手番: ${active.name}`,
      });
    }
    emitState(room);
    ack?.({ ok: true });
  });

  socket.on('combat:setTurnOrder', (payload: { order?: string[] }, ack?: (res: unknown) => void) => {
    const ctx = socketUser.get(socket.id);
    if (!ctx) return ack?.({ ok: false, error: '未参加です' });
    const room = store.get(ctx.roomId);
    if (!room) return ack?.({ ok: false, error: 'ルームがありません' });
    if (!store.isGm(room, ctx.userId)) return ack?.({ ok: false, error: 'GMのみ' });
    if (!payload?.order) return ack?.({ ok: false, error: 'order が必要です' });
    store.setTurnOrder(room, payload.order);
    emitState(room);
    ack?.({ ok: true });
  });

  socket.on('map:resize', (payload: { cols?: number; rows?: number }, ack?: (res: unknown) => void) => {
    const ctx = socketUser.get(socket.id);
    if (!ctx) return ack?.({ ok: false, error: '未参加です' });
    const room = store.get(ctx.roomId);
    if (!room) return ack?.({ ok: false, error: 'ルームがありません' });
    if (!store.isGm(room, ctx.userId)) return ack?.({ ok: false, error: 'GMのみ' });
    const cols = Math.min(40, Math.max(8, Number(payload?.cols) || room.combat.map.cols));
    const rows = Math.min(30, Math.max(6, Number(payload?.rows) || room.combat.map.rows));
    room.combat.map = { cols, rows };
    emitState(room);
    ack?.({ ok: true });
  });

  socket.on('disconnect', () => {
    const ctx = socketUser.get(socket.id);
    socketUser.delete(socket.id);
    if (!ctx) return;
    const room = store.removeUser(ctx.roomId, ctx.userId);
    if (room) emitState(room);
  });
});

httpServer.listen(PORT, () => {
  console.log(`SW25tool server listening on http://localhost:${PORT}`);
});
