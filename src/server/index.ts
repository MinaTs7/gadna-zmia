import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { SERVER_TICK_RATE, SNAPSHOT_RATE, WORLD_RADIUS } from '../shared/constants.js';
import type { ClientMessage, ServerMessage } from '../shared/protocol.js';
import { GameWorld } from './world.js';

const PORT = Number(process.env.PORT) || 3001;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../../dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

interface ClientSession {
  id: string;
  ws: WebSocket;
  lastX: number;
  lastY: number;
  inGame: boolean;
}

const server = http.createServer((req, res) => {
  // Serve built client files in production if dist/ exists
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Slither.io WebSocket server running. Start Vite dev server with `npm run dev`.');
    return;
  }

  const reqPath = (req.url || '/').split('?')[0];
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(500);
      res.end('Internal server error');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws' });
const world = new GameWorld();
const clients = new Map<string, ClientSession>();
let nextClientId = 1;

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

wss.on('connection', (ws) => {
  const id = `p_${nextClientId++}`;
  const session: ClientSession = {
    id,
    ws,
    lastX: 0,
    lastY: 0,
    inGame: false,
  };
  clients.set(id, session);

  send(ws, { type: 'welcome', id, worldRadius: WORLD_RADIUS });

  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientMessage;
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      send(ws, { type: 'pong', t: msg.t });
      return;
    }

    if (msg.type === 'join') {
      // Remove any stale snake for this client before spawning
      world.removeSnake(id);
      const snake = world.spawnSnake(id, msg.name, msg.skinId, false);
      session.lastX = snake.x;
      session.lastY = snake.y;
      session.inGame = true;
      return;
    }

    if (msg.type === 'input') {
      world.setPlayerInput(id, msg.angle, msg.boosting);
    }
  });

  ws.on('close', () => {
    world.removeSnake(id);
    clients.delete(id);
  });

  ws.on('error', () => {
    world.removeSnake(id);
    clients.delete(id);
  });
});

// Fixed-timestep simulation loop (30 Hz)
const TICK_MS = 1000 / SERVER_TICK_RATE;
const SNAPSHOT_MS = 1000 / SNAPSHOT_RATE;

let lastTickTime = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTickTime) / 1000);
  lastTickTime = now;

  const deaths = world.step(dt);

  for (const death of deaths) {
    const client = clients.get(death.snakeId);
    if (client) {
      client.lastX = death.x;
      client.lastY = death.y;
      client.inGame = false;
      send(client.ws, { type: 'dead', summary: death.summary });
    }

    // Broadcast notable eliminations to every connected client for the kill feed
    if (death.feed) {
      const feedMsg = JSON.stringify({ type: 'killfeed', entry: death.feed } satisfies ServerMessage);
      for (const c of clients.values()) {
        if (c.ws.readyState === WebSocket.OPEN) c.ws.send(feedMsg);
      }
    }
  }
}, TICK_MS);

// Network snapshot broadcast loop (20 Hz)
setInterval(() => {
  for (const client of clients.values()) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;

    const snake = world.snakes.get(client.id);
    if (snake && snake.alive) {
      client.lastX = snake.x;
      client.lastY = snake.y;
    }

    const stateMsg = world.buildStateMessage(
      client.inGame ? client.id : null,
      client.lastX,
      client.lastY
    );
    send(client.ws, stateMsg);
  }
}, SNAPSHOT_MS);

server.listen(PORT, () => {
  console.log(`[slither-server] Listening on http://localhost:${PORT} (ws path /ws)`);
});
