import { create } from 'zustand';
import { CanvasConfig, Tab, Widget } from '../types';

interface LiveState {
  widgets: Widget[];
  canvasConfig: CanvasConfig;
  tabs: Tab[];
  activeTabId: string;
  espIp: string;
  espPort: string;
  isConnected: boolean;
  globalMessage: string;
  globalBeepMs: number;
  globalSoundEnabled: boolean;
  setEspIp: (ip: string) => void;
  setEspPort: (port: string) => void;
  setConnected: (status: boolean) => void;
  setCanvasConfig: (config: Partial<CanvasConfig>) => void;
  setRuntimeWidgets: (widgets: Widget[]) => void;
  setTabs: (tabs: Tab[]) => void;
  setActiveTab: (id: string) => void;
  updateWidget: (id: string, attrs: Partial<Widget>) => void;
  setGlobalMessage: (msg: string) => void;
  setGlobalBeepMs: (ms: number) => void;
  setGlobalSoundEnabled: (v: boolean) => void;
}

const KEY = {
  espIp: 'live_espIp',
  espPort: 'live_espPort',
  canvas: 'live_canvasConfig',
  tabs: 'live_tabs',
  activeTabId: 'live_activeTabId',
  beepMs: 'live_globalBeepMs',
};

export const useLiveStore = create<LiveState>((set) => ({
  widgets: [],
  canvasConfig: JSON.parse(localStorage.getItem(KEY.canvas) || '{"width":320,"height":480,"color":"#ffffff"}'),
  tabs: JSON.parse(localStorage.getItem(KEY.tabs) || '[{"id":"tab_1","name":"Tab 1"}]'),
  activeTabId: localStorage.getItem(KEY.activeTabId) || 'tab_1',
  espIp: localStorage.getItem(KEY.espIp) || '',
  espPort: localStorage.getItem(KEY.espPort) || '80',
  isConnected: false,
  globalMessage: '',
  globalBeepMs: Number(localStorage.getItem(KEY.beepMs) || '400') || 400,
  globalSoundEnabled: true,
  setEspIp: (espIp) => {
    set({ espIp });
    localStorage.setItem(KEY.espIp, espIp);
  },
  setEspPort: (espPort) => {
    set({ espPort });
    localStorage.setItem(KEY.espPort, espPort);
  },
  setConnected: (isConnected) => set({ isConnected }),
  setCanvasConfig: (config) => set((state) => {
    const next = { ...state.canvasConfig, ...config };
    localStorage.setItem(KEY.canvas, JSON.stringify(next));
    return { canvasConfig: next };
  }),
  setRuntimeWidgets: (widgets) => set({ widgets }),
  setTabs: (tabs) => set(() => {
    localStorage.setItem(KEY.tabs, JSON.stringify(tabs));
    return { tabs };
  }),
  setActiveTab: (id) => set((state) => {
    if (!state.tabs.some((t) => t.id === id)) return state;
    localStorage.setItem(KEY.activeTabId, id);
    return { activeTabId: id };
  }),
  updateWidget: (id, attrs) => set((state) => ({
    widgets: state.widgets.map((w) => w.id === id ? { ...w, ...attrs } : w),
  })),
  setGlobalMessage: (msg) => set({ globalMessage: msg }),
  setGlobalBeepMs: (ms) => set(() => {
    const clamped = Math.max(0, Math.min(60000, Math.round(ms)));
    localStorage.setItem(KEY.beepMs, String(clamped));
    return { globalBeepMs: clamped };
  }),
  setGlobalSoundEnabled: (v) => set({ globalSoundEnabled: v }),
}));
