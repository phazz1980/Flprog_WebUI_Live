import React, { useEffect, useRef, useState } from 'react';
import { Circle, Group, Layer as KonvaLayer, Rect, Stage as KonvaStage, Text } from 'react-konva';
import { useLiveStore } from './store/liveStore';
import { Tab, Widget } from './types';
import './App.css';

const Stage = (props: any) => <KonvaStage {...props}>{props.children}</KonvaStage>;
const Layer = (props: any) => <KonvaLayer {...props}>{props.children}</KonvaLayer>;

let audioCtx: AudioContext | null = null;
let currentOsc: OscillatorNode | null = null;
let currentGain: GainNode | null = null;
let currentStopTimeout: number | null = null;
let currentPatternTimeout: number | null = null;

const ensureAudioCtx = () => {
  if (!audioCtx) {
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  const ctx = audioCtx;
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    ctx.resume();
  }
  return ctx;
};

const unlockAudioForBeep = () => {
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.001);
  } catch {
    // ignore
  }
};

const stopGlobalBeep = () => {
  if (currentStopTimeout !== null) {
    window.clearTimeout(currentStopTimeout);
    currentStopTimeout = null;
  }
  if (currentPatternTimeout !== null) {
    window.clearTimeout(currentPatternTimeout);
    currentPatternTimeout = null;
  }
  if (currentOsc) {
    try {
      currentOsc.stop();
    } catch {
      // ignore
    }
    currentOsc.disconnect();
    currentOsc = null;
  }
  if (currentGain) {
    currentGain.disconnect();
    currentGain = null;
  }
};

const startGlobalBeep = (totalDurationMs = 400, freq = 880) => {
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  const doPlay = () => {
    stopGlobalBeep();
    const beepLengthMs = 400;
    const pauseMs = 200;
    const periodMs = beepLengthMs + pauseMs;
    const repeats = Math.max(1, Math.floor(totalDurationMs / periodMs) || 1);
    let count = 0;

    const playSingleBeep = () => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.3, now + 0.01);
      gain.gain.linearRampToValueAtTime(0, now + beepLengthMs / 1000);
      osc.start(now);
      osc.stop(now + (beepLengthMs + 50) / 1000);
      currentOsc = osc;
      currentGain = gain;
    };

    const loop = () => {
      if (count >= repeats) return;
      playSingleBeep();
      count += 1;
      currentStopTimeout = window.setTimeout(loop, periodMs);
    };
    loop();
    currentPatternTimeout = window.setTimeout(() => {
      stopGlobalBeep();
    }, totalDurationMs + 200);
  };

  if (ctx.state === 'running') {
    doPlay();
  } else if (ctx.state === 'suspended') {
    ctx.resume().then(() => { if (ctx.state === 'running') doPlay(); }).catch(() => {});
  }
};

// Firmware replies to /ping either with "ESP32-WEBUI" (old) or
// "Flprog_WebUI\nNAME: <device name>" (new).
const isWebUiPing = (text: string) => {
  const t = text.trim().toLowerCase();
  return t.endsWith('esp32-webui') || t.startsWith('flprog_webui');
};

const HtmlInput = ({ widget, onAction, onTextChange, scale = 1 }: { widget: Widget; onAction: any; onTextChange: (id: string, text: string) => void; scale?: number }) => {
  const validateValue = (raw: string): { ok: boolean; error?: string } => {
    const value = raw.trim();
    switch (widget.varType) {
      case 'bool':
        if (value === '0' || value === '1') return { ok: true };
        return { ok: false, error: 'Для типа bool используйте только 0 или 1.' };
      case 'int':
        if (/^-?\d+$/.test(value)) return { ok: true };
        return { ok: false, error: 'Для типа int введите целое число, например 0, -1 или 42.' };
      case 'float':
        if (/^-?\d+(\.\d+)?$/.test(value)) return { ok: true };
        return { ok: false, error: 'Для типа float введите число, например 0, -1 или 3.14 (через точку).' };
      default:
        return { ok: true };
    }
  };

  const handleCommit = (inputEl: HTMLInputElement) => {
    const value = inputEl.value;
    const { ok, error } = validateValue(value);
    if (!ok) {
      if (error) alert(error);
      onTextChange(widget.id, widget.text ?? '');
      return;
    }
    onAction(widget.varName, value.trim(), 'input');
  };

  return (
    <input
      type="text"
      value={widget.text ?? ''}
      onChange={(e) => onTextChange(widget.id, e.target.value)}
      style={{
        position: 'absolute',
        left: `${widget.x * scale}px`,
        top: `${widget.y * scale}px`,
        width: `${widget.width * scale}px`,
        height: `${widget.height * scale}px`,
        boxSizing: 'border-box',
        border: '1px solid #ddd',
        borderRadius: '2px',
        padding: `0 ${5 * scale}px`,
        fontSize: `${14 * scale}px`,
        backgroundColor: widget.color,
        zIndex: 10,
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          const target = e.target as HTMLInputElement;
          handleCommit(target);
          target.blur();
        }
      }}
      onBlur={(e) => {
        handleCommit(e.target as HTMLInputElement);
      }}
    />
  );
};

const WidgetComponent = ({ shapeProps, onChange, onAction }: any) => {
  const [isPressed, setIsPressed] = useState(false);

  const handlePress = (pressed: boolean) => {
    if (shapeProps.type !== 'button') return;
    setIsPressed(pressed);
    onAction(shapeProps.varName, pressed ? '1' : '0');
  };

  const handleToggleSwitch = () => {
    if (shapeProps.type !== 'switch') return;
    const newValue = shapeProps.text === '1' ? '0' : '1';
    onAction(shapeProps.varName, newValue, 'switch');
    onChange({ text: newValue });
  };

  return (
    <Group
      x={shapeProps.x}
      y={shapeProps.y}
      onClick={handleToggleSwitch}
      onTap={handleToggleSwitch}
      onMouseDown={() => handlePress(true)}
      onMouseUp={() => handlePress(false)}
      onTouchStart={() => handlePress(true)}
      onTouchEnd={() => handlePress(false)}
    >
      {shapeProps.type !== 'rect' && (shapeProps.caption ?? '') !== '' && (
        <Text
          text={shapeProps.caption}
          x={0}
          y={-18}
          width={shapeProps.width}
          height={18}
          align="center"
          verticalAlign="middle"
          fill="#374151"
          fontSize={12}
          listening={false}
        />
      )}
      {shapeProps.type === 'led' ? (
        <Circle
          radius={shapeProps.width / 2}
          x={shapeProps.width / 2}
          y={shapeProps.width / 2}
          fill={shapeProps.text === '1' ? shapeProps.color : '#333'}
          stroke="#111"
          strokeWidth={2}
          shadowBlur={shapeProps.text === '1' ? 15 : 0}
          shadowColor={shapeProps.color}
        />
      ) : shapeProps.type === 'label' ? (
        <Text
          text={shapeProps.text}
          width={shapeProps.width}
          height={shapeProps.height}
          align="left"
          verticalAlign="middle"
          fill="#333"
          fontSize={16}
        />
      ) : (
        <Rect
          width={shapeProps.width}
          height={shapeProps.height}
          fill={shapeProps.type === 'switch' ? (shapeProps.text === '1' ? '#22c55e' : '#e5e7eb') : shapeProps.color}
          opacity={isPressed ? 0.7 : 1}
          scaleX={isPressed ? 0.98 : 1}
          scaleY={isPressed ? 0.98 : 1}
          offsetX={isPressed ? shapeProps.width * 0.01 : 0}
          offsetY={isPressed ? shapeProps.height * 0.01 : 0}
          stroke={shapeProps.type === 'input' ? '#ddd' : undefined}
          strokeWidth={shapeProps.type === 'input' ? 1 : 0}
          cornerRadius={shapeProps.type === 'button' ? 5 : shapeProps.type === 'input' ? 2 : shapeProps.type === 'switch' ? shapeProps.height / 2 : 10}
        />
      )}
      {shapeProps.type === 'switch' && (
        <Circle
          radius={shapeProps.height / 2 - 3}
          x={shapeProps.text === '1' ? shapeProps.width - shapeProps.height / 2 : shapeProps.height / 2}
          y={shapeProps.height / 2}
          fill="#ffffff"
          shadowBlur={4}
          shadowColor="rgba(0,0,0,0.15)"
        />
      )}
      {shapeProps.type === 'slider' && (
        <Rect
          width={shapeProps.width}
          height={shapeProps.height}
          fill="transparent"
          onClick={(e: any) => {
            const pos = e.target.getStage()?.getPointerPosition();
            if (pos) {
              const raw = ((pos.x - shapeProps.x) / shapeProps.width) * 100;
              const clamped = Math.max(0, Math.min(100, Math.round(raw)));
              const valueStr = String(clamped);
              onAction(shapeProps.varName, valueStr, 'slider');
              onChange({ text: valueStr });
            }
          }}
        />
      )}
      {shapeProps.type === 'slider' && (
        <Text
          text={shapeProps.text ?? ''}
          x={shapeProps.width + 8}
          y={0}
          width={50}
          height={shapeProps.height}
          align="left"
          verticalAlign="middle"
          fill="#111827"
          fontSize={14}
        />
      )}
      {shapeProps.type === 'button' && (
        <Text
          text={shapeProps.text}
          width={shapeProps.width}
          height={shapeProps.height}
          align="center"
          verticalAlign="middle"
          fill="white"
          fontSize={14}
        />
      )}
    </Group>
  );
};

const toWidgetType = (typeCodeOrType: any): Widget['type'] => {
  if (typeof typeCodeOrType !== 'number') return typeCodeOrType;
  switch (typeCodeOrType) {
    case 0: return 'button';
    case 1: return 'slider';
    case 2: return 'input';
    case 3: return 'led';
    case 4: return 'label';
    case 5: return 'rect';
    case 6: return 'switch';
    default: return 'button';
  }
};

const toVarType = (widgetType: Widget['type']): Widget['varType'] => {
  if (widgetType === 'button' || widgetType === 'led' || widgetType === 'switch') return 'bool';
  if (widgetType === 'slider') return 'int';
  if (widgetType === 'rect') return 'none';
  return 'String';
};

function App() {
  const {
    widgets,
    canvasConfig,
    espIp,
    espPort,
    isConnected,
    tabs,
    activeTabId,
    globalMessage,
    globalBeepMs,
    setEspIp,
    setEspPort,
    setConnected,
    setRuntimeWidgets,
    setTabs,
    setActiveTab,
    updateWidget,
    setGlobalMessage,
    setGlobalBeepMs,
    setGlobalSoundEnabled,
  } = useLiveStore();

  const [isScanning, setIsScanning] = useState(false);
  const [showLeftPanel, setShowLeftPanel] = useState(false);
  const prevSoundEnabledRef = useRef(false);
  const fitRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const [fitSize, setFitSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = fitRef.current;
    if (!el) return;
    const measure = () => {
      const bar = statusRef.current;
      const barH = bar ? bar.offsetHeight + 8 : 0;
      setFitSize({ w: el.clientWidth, h: Math.max(0, el.clientHeight - barH) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('orientationchange', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', measure);
    };
  }, []);

  const getNormalizedPort = () => {
    const raw = espPort.trim();
    if (!raw) return '';
    if (!/^\d+$/.test(raw)) return '';
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > 65535) return '';
    return String(value);
  };

  const buildBaseUrl = (ip: string) => {
    const normalizedPort = getNormalizedPort();
    return normalizedPort ? `http://${ip}:${normalizedPort}` : `http://${ip}`;
  };

  useEffect(() => {
    const unlock = () => {
      const ctx = ensureAudioCtx();
      if (ctx?.state === 'suspended') ctx.resume();
    };
    document.body.addEventListener('click', unlock, { once: true });
    document.body.addEventListener('touchstart', unlock, { once: true });
    return () => {
      document.body.removeEventListener('click', unlock);
      document.body.removeEventListener('touchstart', unlock);
    };
  }, []);

  const scanNetwork = async () => {
    setIsScanning(true);
    const baseIp = espIp.substring(0, espIp.lastIndexOf('.') + 1) || '192.168.1.';
    const foundIps: string[] = [];
    const batchSize = 20;
    for (let i = 1; i <= 254; i += batchSize) {
      const promises = [];
      for (let j = i; j < i + batchSize && j <= 254; j++) {
        const ip = `${baseIp}${j}`;
        promises.push(
          fetch(`${buildBaseUrl(ip)}/ping`, { signal: (AbortSignal as any).timeout(1000) })
            .then((res) => res.text())
            .then((text) => { if (isWebUiPing(text)) foundIps.push(ip); })
            .catch(() => {})
        );
      }
      await Promise.all(promises);
      if (foundIps.length > 0) break;
    }
    if (foundIps.length > 0) {
      setEspIp(foundIps[0]);
      alert(`Found device at ${foundIps[0]}`);
    } else {
      alert('No devices found.');
    }
    setIsScanning(false);
  };

  const connectToEsp = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    unlockAudioForBeep();

    if (isConnected) {
      setConnected(false);
      return;
    }

    if (!espIp) {
      alert('Please enter ESP32 IP address');
      return;
    }
    if (!getNormalizedPort()) {
      alert('Введите корректный порт (1-65535).');
      return;
    }

    try {
      const baseUrl = buildBaseUrl(espIp);
      const pingRes = await fetch(`${baseUrl}/ping`, {
        signal: (AbortSignal as any).timeout(2000),
      });
      const pingText = (await pingRes.text()).trim();
      if (!isWebUiPing(pingText)) {
        alert(`Устройство ответило, но это не Flprog WebUI. Ответ: ${pingText.slice(0, 50) || pingRes.status}`);
        return;
      }

      const cfgRes = await fetch(`${baseUrl}/config`, {
        signal: (AbortSignal as any).timeout(5000),
      });
      const raw = await cfgRes.json();

      let widgetsRaw: any = raw;
      let tabsFromConfig: string[] | null = null;
      let colorsFromConfig: string[] | null = null;

      if (Array.isArray(raw) && raw.length === 3 && Array.isArray(raw[0]) && Array.isArray(raw[1]) && Array.isArray(raw[2])) {
        tabsFromConfig = raw[0] as string[];
        colorsFromConfig = raw[1] as string[];
        widgetsRaw = raw[2];
      } else if (Array.isArray(raw) && raw.length === 2 && Array.isArray(raw[0]) && Array.isArray(raw[1])) {
        tabsFromConfig = raw[0] as string[];
        widgetsRaw = raw[1];
      }

      const mapped: Widget[] = Array.isArray(widgetsRaw)
        ? widgetsRaw.map((w: any) => {
          if (Array.isArray(w)) {
            const [id, typeCodeOrType, x, y, width, height, colorOrIndex, text, tabIndexOrId, varNameMaybe] = w;
            const widgetType = toWidgetType(typeCodeOrType);
            const tabId = tabsFromConfig && typeof tabIndexOrId === 'number'
              ? (tabsFromConfig[tabIndexOrId] || 'tab_1')
              : (tabIndexOrId ?? 'tab_1');
            let color = '#ffffff';
            if (colorsFromConfig && typeof colorOrIndex === 'number') {
              color = colorsFromConfig[colorOrIndex] || '#ffffff';
            } else if (typeof colorOrIndex === 'string') {
              color = colorOrIndex;
            }
            return {
              id,
              type: widgetType,
              x,
              y,
              width,
              height,
              color,
              text,
              tabId,
              varName: typeof varNameMaybe === 'string' && varNameMaybe.length > 0 ? varNameMaybe : id,
              varType: toVarType(widgetType),
            };
          }

          let base = w;
          if (Array.isArray(w.g) && w.g.length >= 4) {
            const [x, y, width, height] = w.g;
            const { g, ...rest } = w;
            base = { ...rest, x, y, width, height };
          }
          const widgetType = toWidgetType(base.type);
          return {
            ...base,
            type: widgetType,
            tabId: base.tabId ?? 'tab_1',
            varName: base.varName || base.id,
            varType: base.varType || toVarType(widgetType),
          };
        })
        : [];

      const runtimeTabs: Tab[] = (tabsFromConfig && tabsFromConfig.length > 0
        ? tabsFromConfig
        : ['tab_1']).map((id, index) => ({ id, name: `Tab ${index + 1}` }));
      setTabs(runtimeTabs);
      setActiveTab(runtimeTabs[0].id);
      setRuntimeWidgets(mapped);
      setConnected(true);
    } catch (err: any) {
      console.error('HTTP connect error', err);
      setConnected(false);
      const msg = err?.message || String(err);
      if (msg.includes('fetch') || msg.includes('Failed')) {
        alert('Не удалось подключиться. Проверьте: 1) IP устройства 2) устройство в той же сети 3) перепрошейте с CORS (Generate Code заново).');
      } else {
        alert(`Ошибка: ${msg}`);
      }
    }
  };

  const sendToEsp = (varName: string, value: string, widgetType?: 'switch' | 'slider' | 'input') => {
    if (!espIp || !getNormalizedPort()) return;
    const setVarName = (widgetType === 'switch' || widgetType === 'slider' || widgetType === 'input')
      ? `${varName}_out`
      : varName;
    fetch(`${buildBaseUrl(espIp)}/set?var=${encodeURIComponent(setVarName)}&value=${encodeURIComponent(value)}`).catch(() => {});
  };

  useEffect(() => {
    if (!isConnected) return;
    const interval = setInterval(async () => {
      const { espIp: ip, widgets: ws, updateWidget: upd, globalBeepMs: beepMs, espPort: port } = useLiveStore.getState();
      if (!ip) return;
      const normalizedPort = port.trim();
      if (!/^\d+$/.test(normalizedPort)) return;
      const portNumber = Number(normalizedPort);
      if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) return;
      const baseUrl = `http://${ip}:${portNumber}`;
      try {
        const res = await fetch(`${baseUrl}/state`, {
          signal: (AbortSignal as any).timeout(3000),
        });
        const state = await res.json();
        Object.entries(state).forEach(([varName, value]) => {
          if (varName === 'ui_message' || varName === 'sound_enabled') return;
          const w = ws.find((x: Widget) => {
            const isBidi = x.type === 'switch' || x.type === 'slider' || x.type === 'input';
            return isBidi ? `${x.varName}_in` === varName : x.varName === varName;
          });
          if (w) {
            if (w.type === 'button') return;
            const text = value === true ? '1' : value === false ? '0' : String(value);
            upd(w.id, { text });
            const isBidi = w.type === 'switch' || w.type === 'slider' || w.type === 'input';
            if (isBidi) {
              fetch(`${baseUrl}/set?var=${encodeURIComponent(w.varName + '_out')}&value=${encodeURIComponent(text)}`).catch(() => {});
            }
          }
        });
        const msg = state.ui_message != null ? String(state.ui_message) : '';
        const soundOn = state.sound_enabled === true || state.sound_enabled === 'true' || state.sound_enabled === 1 || state.sound_enabled === '1';
        if (soundOn) setGlobalMessage(msg);
        setGlobalSoundEnabled(soundOn);
        if (soundOn && !prevSoundEnabledRef.current) {
          unlockAudioForBeep();
          startGlobalBeep(beepMs);
        }
        prevSoundEnabledRef.current = soundOn;
      } catch {
        // ignore polling errors
      }
    }, 500);
    return () => clearInterval(interval);
  }, [isConnected, setGlobalMessage, setGlobalSoundEnabled]);

  const scale = fitSize && fitSize.w > 0 && fitSize.h > 0
    ? Math.max(0.1, Math.min(fitSize.w / canvasConfig.width, fitSize.h / canvasConfig.height))
    : 1;
  const stageW = Math.floor(canvasConfig.width * scale);
  const stageH = Math.floor(canvasConfig.height * scale);

  return (
    <div className="App app-root">
      <div className={`sidebar sidebar-left ${showLeftPanel ? 'mobile-open' : 'mobile-closed'}`}>
        <h3 style={{ marginTop: 0 }}>Live Connect</h3>
        <input type="text" placeholder="192.168.1.100" value={espIp} onChange={(e) => setEspIp(e.target.value)} style={{ width: '100%', padding: '5px', marginBottom: '10px' }} />
        <input
          type="number"
          min={1}
          max={65535}
          placeholder="80"
          value={espPort}
          onChange={(e) => setEspPort(e.target.value)}
          style={{ width: '100%', padding: '5px', marginBottom: '10px' }}
        />
        <button onClick={connectToEsp} style={{ width: '100%', padding: '10px', cursor: 'pointer', backgroundColor: isConnected ? '#ef4444' : '#3b82f6', color: 'white', border: 'none', borderRadius: '4px', fontWeight: 'bold' }}>
          {isConnected ? 'Disconnect' : 'Connect'}
        </button>
        {!isConnected && (
          <button onClick={scanNetwork} disabled={isScanning} style={{ width: '100%', marginTop: '10px', padding: '10px', cursor: 'pointer', backgroundColor: '#6366f1', color: 'white', border: 'none', borderRadius: '4px' }}>
            {isScanning ? 'Scanning...' : 'Scan Network'}
          </button>
        )}
        <h3 style={{ marginTop: '20px' }}>Sound</h3>
        <label style={{ fontSize: '12px' }}>Beep duration (ms):</label>
        <input
          type="number"
          min={0}
          max={60000}
          value={globalBeepMs}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (!Number.isNaN(v)) setGlobalBeepMs(v);
          }}
          style={{ width: '100%', marginBottom: '10px' }}
        />
        <button
          type="button"
          onMouseDown={() => {
            unlockAudioForBeep();
            startGlobalBeep(globalBeepMs);
          }}
          style={{ width: '100%', marginTop: '4px', padding: '8px', cursor: 'pointer', backgroundColor: '#0ea5e9', color: 'white', border: 'none', borderRadius: '4px' }}
        >
          Бип
        </button>
      </div>

      <div className="canvas-container">
        <div className="tabs-bar">
          <select className="tabs-select" value={activeTabId} onChange={(e) => setActiveTab(e.target.value)}>
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>{tab.name}</option>
            ))}
          </select>
        </div>
        <button className="mobile-toggle mobile-toggle-left" onClick={() => setShowLeftPanel((prev) => !prev)}>☰</button>

        <div className="canvas-fit" ref={fitRef}>
          <div
            className="canvas-inner"
            style={{
              width: stageW,
              height: stageH,
              minWidth: stageW,
              minHeight: stageH,
              backgroundColor: canvasConfig.color,
              border: '1px solid #94a3b8',
              boxSizing: 'border-box',
            }}
          >
            {widgets.filter((w) => w.type === 'input' && ((w.tabId || 'tab_1') === activeTabId)).map((w) => (
              <HtmlInput key={`html-${w.id}`} widget={w} scale={scale} onAction={sendToEsp} onTextChange={(id, text) => updateWidget(id, { text })} />
            ))}
            <Stage width={stageW} height={stageH} scaleX={scale} scaleY={scale}>
              <Layer>
                {widgets.filter((w) => (w.tabId || 'tab_1') === activeTabId).map((w) => (
                  <WidgetComponent
                    key={w.id}
                    shapeProps={w}
                    onChange={(attrs: any) => updateWidget(w.id, attrs)}
                    onAction={sendToEsp}
                  />
                ))}
              </Layer>
            </Stage>
          </div>
          <div className="global-status-bar" ref={statusRef} style={{ width: stageW, boxSizing: 'border-box' }}>
            <span className="global-status-text">{globalMessage || ''}</span>
            {globalMessage && (
              <button
                className="global-status-clear"
                onClick={() => {
                  stopGlobalBeep();
                  setGlobalMessage('');
                }}
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
