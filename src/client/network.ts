import { SNAPSHOT_RATE } from '../shared/constants.js';
import type {
  ClientMessage,
  DeathSummary,
  KillFeedEntry,
  ServerMessage,
  SnakeSnapshot,
} from '../shared/protocol.js';

export type StateMessage = Extract<ServerMessage, { type: 'state' }>;

export interface NetworkCallbacks {
  onConnect: () => void;
  onDisconnect: () => void;
  onWelcome: (id: string, worldRadius: number) => void;
  onDead: (summary: DeathSummary) => void;
  onKillFeed: (entry: KillFeedEntry) => void;
  onPing: (ms: number) => void;
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private callbacks: NetworkCallbacks;

  private prevState: StateMessage | null = null;
  private currState: StateMessage | null = null;
  private lastStateTime = 0;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.callbacks.onConnect();
      this.startPingLoop();
    });

    ws.addEventListener('message', (event) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'welcome') {
        this.callbacks.onWelcome(msg.id, msg.worldRadius);
      } else if (msg.type === 'state') {
        this.prevState = this.currState;
        this.currState = msg;
        this.lastStateTime = performance.now();
      } else if (msg.type === 'dead') {
        this.callbacks.onDead(msg.summary);
      } else if (msg.type === 'killfeed') {
        this.callbacks.onKillFeed(msg.entry);
      } else if (msg.type === 'pong') {
        this.callbacks.onPing(Math.max(0, Math.round(performance.now() - msg.t)));
      }
    });

    ws.addEventListener('close', () => {
      this.stopPingLoop();
      this.callbacks.onDisconnect();
      this.scheduleReconnect();
    });

    ws.addEventListener('error', () => {
      ws.close();
    });
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public sendJoin(name: string, skinId: string): void {
    this.send({ type: 'join', name, skinId });
  }

  public sendInput(angle: number, boosting: boolean): void {
    this.send({ type: 'input', angle, boosting });
  }

  /**
   * Returns an interpolated snapshot between the previous and latest server states
   * so rendering stays silky-smooth at 60-144Hz despite 20Hz network ticks.
   */
  public getInterpolatedState(now: number): StateMessage | null {
    if (!this.currState) return null;
    if (!this.prevState) return this.currState;

    const intervalMs = 1000 / SNAPSHOT_RATE;
    const t = Math.max(0, Math.min(1, (now - this.lastStateTime) / intervalMs));

    const prevMap = new Map<string, SnakeSnapshot>();
    for (const s of this.prevState.snakes) {
      prevMap.set(s.id, s);
    }

    const snakes: SnakeSnapshot[] = this.currState.snakes.map((curr) => {
      const prev = prevMap.get(curr.id);
      if (!prev) return curr;

      const len = curr.points.length;
      const pts = new Array<number>(len);
      const prevLen = prev.points.length;

      for (let i = 0; i < len; i += 2) {
        const px = i < prevLen ? prev.points[i] : curr.points[i];
        const py = i + 1 < prevLen ? prev.points[i + 1] : curr.points[i + 1];
        pts[i] = px + (curr.points[i] - px) * t;
        pts[i + 1] = py + (curr.points[i + 1] - py) * t;
      }

      // Shortest-arc angle lerp
      let angleDiff = curr.angle - prev.angle;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

      return {
        ...curr,
        angle: prev.angle + angleDiff * t,
        points: pts,
      };
    });

    const cameraX = this.prevState.cameraX + (this.currState.cameraX - this.prevState.cameraX) * t;
    const cameraY = this.prevState.cameraY + (this.currState.cameraY - this.prevState.cameraY) * t;

    return {
      ...this.currState,
      cameraX,
      cameraY,
      snakes,
    };
  }

  private send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.send({ type: 'ping', t: performance.now() });
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', t: performance.now() });
    }, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 1500);
  }
}
