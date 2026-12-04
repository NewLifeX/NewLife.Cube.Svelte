/**
 * 通知状态与实时流。
 *
 * - 未读数与最近消息：铃铛与消息中心共享；
 * - SSE：先取一次性 ticket，再建 EventSource；断线按 3s→6s→12s→30s 退避重连；
 * - 兜底：60 秒增量轮询，页面隐藏时暂停；
 * - 退出登录或进入认证页时停止。
 */
import { get, writable } from 'svelte/store';
import type { NotifyItem } from '#lib/utils/notify.ts';
import {
  buildNotifyStreamUrl,
  fetchNotifyCount,
  fetchNotifyIncremental,
  fetchNotifyRecent,
  fetchNotifyStreamTicket,
} from '#lib/utils/notify.ts';

/** 连接状态 */
export type NotifyStreamState = 'idle' | 'connecting' | 'online' | 'reconnecting' | 'offline';

export const unreadCount = writable(0);
export const recentNotifications = writable<NotifyItem[]>([]);
export const streamState = writable<NotifyStreamState>('idle');
export const lastNotifyError = writable('');

/** 重连退避（毫秒） */
export const RECONNECT_DELAYS = [3000, 6000, 12000, 30000];
/** 轮询兜底间隔 */
export const POLL_INTERVAL = 60_000;

let source: EventSource | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let attempt = 0;
let lastId = 0;
let started = false;
let generation = 0;

/** 刷新未读数 */
export async function refreshUnread(): Promise<number> {
  try {
    const count = await fetchNotifyCount();
    unreadCount.set(count);
    return count;
  } catch {
    return get(unreadCount);
  }
}

/** 刷新最近消息 */
export async function refreshRecent(size = 10): Promise<NotifyItem[]> {
  try {
    const list = await fetchNotifyRecent(size);
    recentNotifications.set(list);
    return list;
  } catch {
    return get(recentNotifications);
  }
}

/** 同时刷新未读数与最近消息 */
export async function refreshNotify(size = 10): Promise<void> {
  await Promise.all([refreshUnread(), refreshRecent(size)]);
}

/** 取下一次重连延迟 */
export function nextReconnectDelay(attemptIndex: number): number {
  return RECONNECT_DELAYS[Math.min(Math.max(0, attemptIndex), RECONNECT_DELAYS.length - 1)];
}

function emitNew(item: NotifyItem) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('cube:notify-new', { detail: item }));
}

function ensurePolling() {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    void pollIncremental();
  }, POLL_INTERVAL);
}

async function pollIncremental() {
  try {
    const list = await fetchNotifyIncremental(lastId, 20);
    if (list.length) {
      for (const item of list) lastId = Math.max(lastId, Number(item.id) || 0);
      await refreshNotify();
      for (const item of list) emitNew(item);
    }
    await refreshUnread();
  } catch {
    /* 轮询失败保持静默，下次继续 */
  }
}

function cleanupSource() {
  if (source) {
    source.close();
    source = null;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

async function connect(gen: number) {
  if (!started || gen !== generation || typeof window === 'undefined') return;
  cleanupSource();
  streamState.set(attempt === 0 ? 'connecting' : 'reconnecting');
  lastNotifyError.set('');

  let ticket = '';
  try {
    ticket = await fetchNotifyStreamTicket();
  } catch {
    scheduleReconnect(gen);
    return;
  }
  if (!ticket || gen !== generation) {
    scheduleReconnect(gen);
    return;
  }

  const current = new EventSource(buildNotifyStreamUrl(ticket, lastId));
  source = current;

  current.onopen = () => {
    attempt = 0;
    streamState.set('online');
    lastNotifyError.set('');
  };

  current.addEventListener('notification', (event) => {
    try {
      const item = JSON.parse((event as MessageEvent).data) as NotifyItem;
      if (item?.id) lastId = Math.max(lastId, Number(item.id) || 0);
      recentNotifications.update((list) => [item, ...list.filter((entry) => entry.id !== item.id)].slice(0, 20));
      unreadCount.update((count) => count + 1);
      emitNew(item);
    } catch {
      /* 忽略非法负载 */
    }
  });

  current.addEventListener('count', (event) => {
    try {
      const payload = JSON.parse((event as MessageEvent).data) as { count?: number };
      if (typeof payload.count === 'number') unreadCount.set(payload.count);
    } catch {
      /* ignore */
    }
  });

  current.onerror = () => {
    if (gen !== generation) return;
    current.close();
    if (source === current) source = null;
    scheduleReconnect(gen);
  };
}

function scheduleReconnect(gen: number) {
  if (!started || gen !== generation) return;
  cleanupSource();
  const delay = nextReconnectDelay(attempt);
  attempt += 1;
  streamState.set('reconnecting');
  reconnectTimer = setTimeout(() => void connect(gen), delay);
}

/** 启动实时流（幂等） */
export function startNotifyStream(): void {
  if (typeof window === 'undefined' || started) return;
  started = true;
  generation += 1;
  attempt = 0;
  ensurePolling();
  void refreshNotify();
  void connect(generation);
  document.addEventListener('visibilitychange', onVisibilityChange);
}

function onVisibilityChange() {
  if (typeof document === 'undefined') return;
  if (document.hidden) {
    cleanupSource();
    streamState.set('idle');
  } else if (started) {
    attempt = 0;
    void connect(generation);
  }
}

/** 停止实时流并清空状态 */
export function stopNotifyStream(): void {
  started = false;
  generation += 1;
  cleanupSource();
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  streamState.set('offline');
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
}

/** 重置（退出登录） */
export function resetNotify(): void {
  stopNotifyStream();
  unreadCount.set(0);
  recentNotifications.set([]);
  lastId = 0;
  attempt = 0;
  lastNotifyError.set('');
}
