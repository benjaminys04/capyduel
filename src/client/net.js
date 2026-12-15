import { CONFIG } from '../config.js';

export function addresses({ protocol, host, origin, search }) {
  const override = new URLSearchParams(search).get('server');
  const file = protocol === 'file:';
  const local = override ? /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(override) : protocol === 'http:';
  const target = override || (file ? CONFIG.net.host : host);
  return {
    socket: (local ? 'ws://' : 'wss://') + target,
    invite: file || host === CONFIG.net.host ? 'https://' + CONFIG.net.host : origin,
  };
}

// Keep callbacks ordered even if the debug delay is reduced in transit.
function pipeline(delay) {
  let lastDue = 0;
  const waiting = [];
  return function enqueue(fn, ms = delay()) {
    if (!ms && !waiting.length) return fn();
    const now = performance.now();
    lastDue = Math.max(lastDue, now + ms);
    const item = { fn, ready: false };
    waiting.push(item);
    setTimeout(() => {
      item.ready = true;
      while (waiting[0]?.ready) waiting.shift().fn();
    }, lastDue - now);
  };
}

export function connect(path, handlers, delay = () => 0) {
  const incoming = pipeline(delay);
  const outgoing = pipeline(delay);
  const samples = [];
  let status = 'connecting';
  let rtt = null;
  let timer, socket;

  function send(message) {
    const text = JSON.stringify(message);
    outgoing(() => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(text);
    });
  }

  function close() {
    clearInterval(timer);
    status = 'closed';
    outgoing(() => socket?.close(), 0);
  }

  function receive(data) {
    if (status === 'closed') return;
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return handlers.error();
    }
    if (!msg || typeof msg.t !== 'string') return handlers.error();
    if (msg.t !== 'pong') return handlers.message(msg);
    samples.push(performance.now() - msg.c);
    if (samples.length > 5) samples.shift();
    const sorted = samples.slice().sort((a, b) => a - b);
    const mid = sorted.length / 2;
    rtt = Math.round((sorted[Math.floor(mid)] + sorted[Math.ceil(mid) - 1]) / 2);
  }

  try {
    socket = new WebSocket(addresses(location).socket + path);
    socket.onopen = () => {
      if (status === 'closed') return;
      status = 'open';
      timer = setInterval(() => send({ t: 'ping', c: performance.now() }), CONFIG.net.pingInterval * 1000);
      handlers.open();
    };
    socket.onmessage = event => incoming(() => receive(event.data));
    socket.onerror = () => incoming(() => {
      if (status !== 'closed') handlers.error();
    }, 0);
    socket.onclose = event => {
      clearInterval(timer);
      incoming(() => {
        if (status === 'closed') return;
        status = 'closed';
        handlers.close(event);
      }, 0);
    };
  } catch {
    queueMicrotask(() => {
      if (status !== 'closed') handlers.error();
    });
  }

  return { send, close, get status() { return status; }, get rtt() { return rtt; } };
}
