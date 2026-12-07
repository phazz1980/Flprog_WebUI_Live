import { Capacitor, CapacitorHttp } from '@capacitor/core';

// In the Android app requests go through the native HTTP client, which is not
// subject to the WebView's CORS / mixed-content rules. In a browser we fall
// back to fetch().
const isNative = Capacitor.isNativePlatform();

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(`timeout ${ms} ms`)), ms);
    p.then(
      (v) => { window.clearTimeout(t); resolve(v); },
      (e) => { window.clearTimeout(t); reject(e); },
    );
  });

export async function httpGetText(url: string, timeoutMs = 3000): Promise<string> {
  if (isNative) {
    const res = await withTimeout(
      CapacitorHttp.get({ url, connectTimeout: timeoutMs, readTimeout: timeoutMs, responseType: 'text' }),
      timeoutMs + 500,
    );
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
    return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
  }
  const res = await fetch(url, { signal: (AbortSignal as any).timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function httpGetJson(url: string, timeoutMs = 3000): Promise<any> {
  const text = await httpGetText(url, timeoutMs);
  return JSON.parse(text);
}
