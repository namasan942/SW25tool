import { create } from 'zustand';
import type { RoomState, UserInfo } from '@shared/types';
import { getSocket, resetSocket } from './socket';

interface SessionStore {
  room: RoomState | null;
  me: UserInfo | null;
  /** 未配置コマの配置用選択 */
  selectedUnitId: string | null;
  /** マップ上コマクリック時の詳細表示 */
  detailUnitId: string | null;
  leftTab: 'units' | 'import' | 'combat';
  setLeftTab: (tab: 'units' | 'import' | 'combat') => void;
  selectUnit: (id: string | null) => void;
  openDetail: (id: string) => void;
  closeDetail: () => void;
  enter: (room: RoomState, me: UserInfo) => void;
  leave: () => void;
  bindSocket: () => () => void;
}

export const useSession = create<SessionStore>((set, get) => ({
  room: null,
  me: null,
  selectedUnitId: null,
  detailUnitId: null,
  leftTab: 'units',
  setLeftTab: (leftTab) => set({ leftTab }),
  selectUnit: (selectedUnitId) => set({ selectedUnitId, detailUnitId: null }),
  openDetail: (id) => set({ detailUnitId: id, selectedUnitId: id, leftTab: 'units' }),
  closeDetail: () => set({ detailUnitId: null }),
  enter: (room, me) => set({ room, me, selectedUnitId: null, detailUnitId: null }),
  leave: () => {
    resetSocket();
    set({ room: null, me: null, selectedUnitId: null, detailUnitId: null });
  },
  bindSocket: () => {
    const socket = getSocket();
    const onState = (room: RoomState) => {
      const selected = get().selectedUnitId;
      const detail = get().detailUnitId;
      const ids = new Set(room.combat.units.map((u) => u.id));
      set({
        room,
        selectedUnitId: selected && ids.has(selected) ? selected : null,
        detailUnitId: detail && ids.has(detail) ? detail : null,
      });
    };
    socket.on('room:state', onState);
    return () => {
      socket.off('room:state', onState);
    };
  },
}));

export function useIsGm(): boolean {
  const room = useSession((s) => s.room);
  const me = useSession((s) => s.me);
  return Boolean(room && me && room.gmId === me.id);
}
