#!/usr/bin/env node
// Minimal MCP stdio server for CircuitSim (dependency-free, JSON-RPC over stdio).
// Tools let an agent inspect components, validate circuits, and run headless WASM simulations.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WASM_PATH = path.join(ROOT, 'public', 'wasm', 'circuit_engine.wasm');

const SERVER_INFO = { name: 'circuit-sim', version: '0.1.0' };
const PROTOCOL_VERSION = '2024-11-05';

const T = {
  WIRE: 1, GROUND: 2, RESISTOR: 3, CAPACITOR: 4, INDUCTOR: 5, VOLTAGE: 6, CURRENT: 7,
  RAIL: 8, SWITCH: 9, POT: 10, LAMP: 11, DIODE: 12, LED: 13, ZENER: 14, TRANSISTOR: 15,
  MOSFET: 16, OPAMP: 17, COMPARATOR: 18, AND: 19, OR: 20, NAND: 21, NOR: 22, XOR: 23,
  XNOR: 24, INVERTER: 25, BUFFER: 26, LOGIC_INPUT: 27, CLOCK_INPUT: 28, LOGIC_OUTPUT: 29,
  DFF: 30, ADC: 31, DAC: 32, TRANSFORMER: 33, SPARK_GAP: 34, AMMETER: 35, VOLTMETER: 36,
  OHMMETER: 37, PROBE_RED: 101, PROBE_BLACK: 102, IC_DUMMY: 103, BATTERY_DC: 104,
};
const F_CLOSED = 1;
const F_MOMENTARY = 2;
const F_PNP = 0x100;
const F_CT = 0x200;
const WF = { DC: 0, AC: 1, SQUARE: 2, TRIANGLE: 3, SAWTOOTH: 4, PULSE: 5 };

const COMPONENTS = [
  { type: 1, name: 'Wire', category: 'Passive', posts: 2, defaults: { params: [] } },
  { type: 3, name: 'Resistor', category: 'Passive', posts: 2, defaults: { params: [1000] }, edits: [{ label: 'Resistance', param: 0, unit: 'Ω' }] },
  { type: 4, name: 'Capacitor', category: 'Passive', posts: 2, defaults: { params: [1e-5, 0.001] }, edits: [{ label: 'Capacitance', param: 0, unit: 'F' }, { label: 'Initial Voltage', param: 1, unit: 'V' }] },
  { type: 5, name: 'Inductor', category: 'Passive', posts: 2, defaults: { params: [0.001, 0] }, edits: [{ label: 'Inductance', param: 0, unit: 'H' }, { label: 'Initial Current', param: 1, unit: 'A' }] },
  { type: 10, name: 'Potentiometer', category: 'Passive', posts: 3, defaults: { params: [1000, 0.5] } },
  { type: 9, name: 'Switch', category: 'Passive', posts: 2, defaults: { params: [0], flags: 0 }, notes: 'flags bit 1 closed' },
  { type: 11, name: 'Lamp', category: 'Passive', posts: 2, defaults: { params: [100] } },
  { type: 2, name: 'Ground', category: 'Sources', posts: 1, defaults: { params: [] } },
  { type: 6, name: 'Voltage Source', category: 'Sources', posts: 2, defaults: { params: [40, 5, 0, 0, 0.5], flags: WF.DC }, notes: 'params=[freq,peak,offset,phaseDeg,duty], flags=waveform 0..5' },
  { type: 104, name: 'DC Battery', category: 'Sources', posts: 2, defaults: { params: [0, 5, 0, 0, 0.5], flags: WF.DC }, notes: 'editor symbol; mapped to Voltage Source for simulation' },
  { type: 7, name: 'Current Source', category: 'Sources', posts: 2, defaults: { params: [0.01] } },
  { type: 8, name: 'Voltage Rail', category: 'Sources', posts: 1, defaults: { params: [5] } },
  { type: 35, name: 'Ammeter', category: 'Probes', posts: 2, defaults: { params: [] } },
  { type: 36, name: 'Voltmeter', category: 'Probes', posts: 2, defaults: { params: [] } },
  { type: 37, name: 'Ohmmeter', category: 'Probes', posts: 2, defaults: { params: [] } },
  { type: 101, name: 'Probe Red', category: 'Probes', posts: 1, defaults: { params: [] }, notes: 'JS-only, mapped to voltmeter' },
  { type: 102, name: 'Probe Black', category: 'Probes', posts: 1, defaults: { params: [] }, notes: 'JS-only, mapped to voltmeter' },
  { type: 12, name: 'Diode', category: 'Active', posts: 2, defaults: { params: [1.7143528192808883e-7, 0, 0, 2] } },
  { type: 13, name: 'LED', category: 'Active', posts: 2, defaults: { params: [2.7625090758684215e-34, 0, 0, 1] } },
  { type: 14, name: 'Zener Diode', category: 'Active', posts: 2, defaults: { params: [1.7143528192808883e-7, 5.1, 0, 2] } },
  { type: 15, name: 'NPN Transistor', category: 'Active', posts: 3, defaults: { params: [100, 1e-13], flags: 0 }, notes: 'posts [base, collector, emitter]' },
  { type: 15, name: 'PNP Transistor', category: 'Active', posts: 3, defaults: { params: [100, 1e-13], flags: F_PNP }, notes: 'same type as NPN with F_PNP=0x100' },
  { type: 16, name: 'N-MOSFET', category: 'Active', posts: 3, defaults: { params: [1.5, 0.02], flags: 0 } },
  { type: 16, name: 'P-MOSFET', category: 'Active', posts: 3, defaults: { params: [1.5, 0.02], flags: F_PNP } },
  { type: 17, name: 'Op-Amp', category: 'Active', posts: 3, defaults: { params: [15, -15, 100000] } },
  { type: 18, name: 'Comparator', category: 'Active', posts: 3, defaults: { params: [15, -15] } },
  { type: 33, name: 'Transformer', category: 'Active', posts: 4, defaults: { params: [0.004, 1, 0.999], flags: 0 }, notes: 'posts [p0,p1,p2,p3] = primary top,bottom,secondary top,bottom per layout' },
  { type: 33, name: 'Current Transformer (CT)', category: 'Active', posts: 4, defaults: { params: [1e-6, 100, 0.999], flags: F_CT }, notes: 'same engine type as Transformer with F_CT=0x200' },
  { type: 103, name: 'Generic IC', category: 'Active', posts: 4, defaults: { params: [] }, notes: 'visual placeholder, engine no-op' },
  { type: 34, name: 'Spark Gap', category: 'Other', posts: 2, defaults: { params: [1000] } },
  { type: 19, name: 'AND Gate', category: 'Logic', posts: 3, defaults: { params: [5], flags: 2 } },
  { type: 20, name: 'OR Gate', category: 'Logic', posts: 3, defaults: { params: [5], flags: 2 } },
  { type: 21, name: 'NAND Gate', category: 'Logic', posts: 3, defaults: { params: [5], flags: 2 } },
  { type: 22, name: 'NOR Gate', category: 'Logic', posts: 3, defaults: { params: [5], flags: 2 } },
  { type: 23, name: 'XOR Gate', category: 'Logic', posts: 3, defaults: { params: [5], flags: 2 } },
  { type: 24, name: 'XNOR Gate', category: 'Logic', posts: 3, defaults: { params: [5], flags: 2 } },
  { type: 25, name: 'Inverter', category: 'Logic', posts: 2, defaults: { params: [5] } },
  { type: 26, name: 'Buffer', category: 'Logic', posts: 2, defaults: { params: [5] } },
  { type: 27, name: 'Logic Input', category: 'Logic', posts: 1, defaults: { params: [5], flags: 0 } },
  { type: 28, name: 'Clock Input', category: 'Logic', posts: 1, defaults: { params: [5, 100] } },
  { type: 29, name: 'Logic Output', category: 'Logic', posts: 1, defaults: { params: [5] } },
  { type: 30, name: 'D Flip-Flop', category: 'Logic', posts: 4, defaults: { params: [5] } },
  { type: 31, name: 'ADC (4-bit)', category: 'Logic', posts: 5, defaults: { params: [5] } },
  { type: 32, name: 'DAC (4-bit)', category: 'Logic', posts: 5, defaults: { params: [5] } },
];

const PRESETS = {
  'voltage-divider': {
    name: 'Voltage Divider',
    build: () => ({
      format: 'circuit-sim', version: 1, name: 'Voltage Divider', savedAt: new Date().toISOString(), view: null, scopeIds: [],
      elements: [
        { id: 1, type: 8, flags: 0, posts: [[200, 80]], params: [5] },
        { id: 2, type: 1, flags: 0, posts: [[200, 80], [200, 120]], params: [] },
        { id: 3, type: 3, flags: 0, posts: [[200, 120], [200, 200]], params: [1000] },
        { id: 4, type: 3, flags: 0, posts: [[200, 200], [200, 280]], params: [1000] },
        { id: 5, type: 2, flags: 0, posts: [[200, 280]], params: [] },
        { id: 6, type: 36, flags: 0, posts: [[200, 200], [200, 280]], params: [] },
      ],
    }),
  },
  'rc-charging': {
    name: 'RC Charging',
    build: () => ({
      format: 'circuit-sim', version: 1, name: 'RC Charging', savedAt: new Date().toISOString(), view: null, scopeIds: [],
      elements: [
        { id: 1, type: 6, flags: 0, posts: [[120, 120], [120, 260]], params: [0, 5, 0, 0, 0.5] },
        { id: 2, type: 1, flags: 0, posts: [[120, 120], [220, 120]], params: [] },
        { id: 3, type: 3, flags: 0, posts: [[220, 120], [320, 120]], params: [1000] },
        { id: 4, type: 4, flags: 0, posts: [[320, 120], [320, 260]], params: [0.000001, 0.001] },
        { id: 5, type: 1, flags: 0, posts: [[320, 260], [120, 260]], params: [] },
        { id: 6, type: 2, flags: 0, posts: [[120, 260]], params: [] },
      ],
    }),
  },
};

function jsonText(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}
function errText(message) {
  return { content: [{ type: 'text', text: String(message) }], isError: true };
}

function normalizeCircuit(input) {
  if (typeof input === 'string') input = JSON.parse(input);
  if (Array.isArray(input)) {
    return { format: 'circuit-sim', version: 1, name: 'Circuit', savedAt: new Date().toISOString(), view: null, scopeIds: [], elements: input };
  }
  if (!input || typeof input !== 'object') throw new Error('Circuit must be a JSON object or array of elements.');
  const elements = input.elements;
  if (!Array.isArray(elements)) throw new Error('Circuit JSON must contain an "elements" array.');
  return { format: 'circuit-sim', version: 1, name: input.name || 'Circuit', savedAt: input.savedAt || new Date().toISOString(), view: input.view ?? null, scopeIds: Array.isArray(input.scopeIds) ? input.scopeIds : [], elements };
}

function validateCircuit(input) {
  const circuit = normalizeCircuit(input);
  const warnings = [];
  const seen = new Set();
  const known = new Set(COMPONENTS.map((c) => c.type));
  if (circuit.elements.length === 0) warnings.push('Circuit has no elements.');
  circuit.elements.forEach((e, i) => {
    const label = `elements[${i}]`;
    if (!e || typeof e !== 'object') throw new Error(`${label} must be an object.`);
    if (!Number.isFinite(e.type)) throw new Error(`${label}.type must be a number.`);
    if (!known.has(e.type)) throw new Error(`${label}.type ${e.type} is unknown. Use list_components.`);
    if (!Array.isArray(e.posts) || e.posts.length < 1) throw new Error(`${label}.posts must be a non-empty array.`);
    for (const p of e.posts) {
      if (!Array.isArray(p) || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
        throw new Error(`${label}.posts must contain [x,y] numeric pairs.`);
      }
    }
    if (e.params !== undefined && !Array.isArray(e.params)) throw new Error(`${label}.params must be an array when present.`);
    const id = e.id;
    if (Number.isFinite(id)) {
      if (seen.has(id)) warnings.push(`${label} has duplicate id ${id}.`);
      seen.add(id);
    } else {
      warnings.push(`${label} is missing numeric id.`);
    }
  });
  const hasGround = circuit.elements.some((e) => e.type === T.GROUND || e.type === T.RAIL);
  if (!hasGround) warnings.push('No Ground/Rail found; add a Ground for a stable reference.');
  return { ok: true, name: circuit.name, elementCount: circuit.elements.length, warnings, circuit };
}

function mapForEngine(elms) {
  const blackTip = elms.find((e) => e.type === T.PROBE_BLACK)?.posts?.[0] ?? null;
  return elms.map((e) => {
    if (e.type === T.PROBE_RED) {
      const tip = e.posts?.[0] ?? [0, 0];
      return { etype: T.VOLTMETER, flags: 0, posts: [tip, blackTip ?? tip], params: [] };
    }
    if (e.type === T.PROBE_BLACK) {
      const tip = e.posts?.[0] ?? [0, 0];
      return { etype: T.VOLTMETER, flags: 0, posts: [tip, tip], params: [] };
    }
    if (e.type === T.BATTERY_DC) {
      return { etype: T.VOLTAGE, flags: e.flags ?? WF.DC, posts: e.posts ?? [], params: e.params ?? [0, 5, 0, 0, 0.5] };
    }
    return { etype: e.type, flags: e.flags ?? 0, posts: e.posts ?? [], params: e.params ?? [] };
  });
}

async function simulateCircuit(input) {
  const { circuit } = validateCircuit(input.circuit ?? input);
  const timeMs = Number.isFinite(input.timeMs) ? input.timeMs : 20;
  const dtMaxUs = Number.isFinite(input.dtMaxUs) ? input.dtMaxUs : 5;
  const raw = mapForEngine(circuit.elements);
  const wasmBytes = readFileSync(WASM_PATH);
  const { instance } = await WebAssembly.instantiate(wasmBytes, { env: { perf_now: () => performance.now() } });
  const w = instance.exports;
  const sim = w.sim_new();
  const I32_STRIDE = 14, F64_STRIDE = 8;
  const i32 = new Int32Array(raw.length * I32_STRIDE);
  const f64 = new Float64Array(raw.length * F64_STRIDE);
  raw.forEach((e, k) => {
    const b = k * I32_STRIDE;
    i32[b] = e.etype; i32[b + 1] = e.flags;
    for (let j = 0; j < 6; j++) {
      i32[b + 2 + j * 2] = e.posts[j]?.[0] ?? 0;
      i32[b + 3 + j * 2] = e.posts[j]?.[1] ?? 0;
    }
    for (let j = 0; j < 8; j++) f64[k * F64_STRIDE + j] = e.params[j] ?? 0;
  });
  const p1 = w.sim_alloc(sim, i32.byteLength);
  new Uint8Array(w.memory.buffer, p1, i32.byteLength).set(new Uint8Array(i32.buffer));
  const p2 = w.sim_alloc(sim, f64.byteLength);
  new Uint8Array(w.memory.buffer, p2, f64.byteLength).set(new Uint8Array(f64.buffer));
  w.sim_load(sim, p1, p2, raw.length);
  const ar = w.sim_analyze(sim);
  if (ar !== 0) {
    const ptr = w.sim_error(sim);
    const msg = ptr ? new TextDecoder().decode(new Uint8Array(w.memory.buffer)).slice(ptr).split('\0')[0] : 'analyze failed';
    throw new Error(msg);
  }
  const dt = dtMaxUs * 1e-6;
  w.sim_set_dt_max(sim, dt);
  const steps = Math.max(1, Math.round((timeMs * 1e-3) / dt));
  w.sim_run(sim, steps, 10000);

  const nNodes = w.sim_node_count(sim);
  const nodesPtr = w.sim_nodes_ptr(sim);
  const nodeVoltages = Array.from(new Float64Array(w.memory.buffer, nodesPtr, nNodes));

  const nElms = w.sim_elem_count(sim);
  const outPtr = w.sim_elem_out_ptr(sim);
  const outs = new Float64Array(w.memory.buffer, outPtr, nElms * 8);
  const flagsPtr = w.sim_elem_flags_ptr(sim);
  const flagsArr = new Uint32Array(w.memory.buffer, flagsPtr, nElms * 2);

  // node mapping per element post (for convenience)
  const postPtr = w.sim_elem_nodes_ptr ? w.sim_elem_nodes_ptr(sim) : 0;
  const postNodes = postPtr ? Array.from(new Uint32Array(w.memory.buffer, postPtr, nElms * 6)) : null;

  const elements = circuit.elements.map((e, i) => {
    const base = i * 8;
    const o = Array.from(outs.slice(base, base + 8));
    return {
      index: i,
      id: e.id ?? null,
      type: e.type,
      name: (() => { const byType = COMPONENTS.filter((c) => c.type === e.type); const exact = byType.find((c) => (c.defaults?.flags ?? 0) === (e.flags ?? 0)); return (exact || byType[0])?.name ?? `type ${e.type}`; })(),
      posts: e.posts,
      nodeVoltages: postNodes ? e.posts.map((_, j) => { const n = postNodes[i * 6 + j]; return n === 0xffffffff ? null : nodeVoltages[n] ?? null; }) : undefined,
      output: { vd: o[0], power: o[1], i0: o[2], i1: o[3], i2: o[4], i3: o[5], extra: o[6] },
      stateFlags: flagsArr[i * 2] ?? 0,
    };
  });

  return {
    ok: true,
    timeMs,
    dtMaxUs,
    steps,
    nodeCount: nNodes,
    nodeVoltages,
    elements,
  };
}

const TOOLS = [
  {
    name: 'list_components',
    description: 'List CircuitSim component types with IDs, posts, default params, and notes.',
    inputSchema: { type: 'object', properties: { category: { type: 'string', description: 'Optional category filter: Passive, Sources, Probes, Active, Logic, Other' } } },
  },
  {
    name: 'get_component',
    description: 'Get one component metadata entry by numeric type ID or name.',
    inputSchema: { type: 'object', properties: { type: { type: 'number' }, name: { type: 'string' } } },
  },
  {
    name: 'list_presets',
    description: 'List built-in circuit presets available from the MCP server.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_preset',
    description: 'Get a built-in preset as CircuitSim .circuit.json.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Preset id, e.g. voltage-divider or rc-charging' } }, required: ['name'] },
  },
  {
    name: 'validate_circuit',
    description: 'Validate a CircuitSim circuit JSON object/array and return normalized circuit + warnings.',
    inputSchema: { type: 'object', properties: { circuit: { description: 'Circuit JSON object, elements array, or JSON string' } }, required: ['circuit'] },
  },
  {
    name: 'create_circuit',
    description: 'Create a normalized .circuit.json object from a name and elements array.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        elements: { type: 'array', description: 'Array of {id,type,flags,posts,params,labelOff?}' },
        scopeIds: { type: 'array', items: { type: 'number' } },
      },
      required: ['elements'],
    },
  },
  {
    name: 'simulate_circuit',
    description: 'Run headless CircuitSim WASM simulation for a circuit and return node voltages and per-element outputs.',
    inputSchema: {
      type: 'object',
      properties: {
        circuit: { description: 'Circuit JSON object, elements array, or JSON string' },
        timeMs: { type: 'number', description: 'Simulation duration in milliseconds (default 20)' },
        dtMaxUs: { type: 'number', description: 'Max timestep in microseconds (default 5)' },
      },
      required: ['circuit'],
    },
  },
];

async function callTool(name, args) {
  args = args && typeof args === 'object' ? args : {};
  switch (name) {
    case 'list_components': {
      const cat = typeof args.category === 'string' ? args.category.toLowerCase() : null;
      const items = cat ? COMPONENTS.filter((c) => c.category.toLowerCase() === cat) : COMPONENTS;
      return jsonText({ count: items.length, components: items, flags: { F_CLOSED, F_MOMENTARY, F_PNP, F_CT, WAVEFORMS: WF } });
    }
    case 'get_component': {
      const t = args.type;
      const n = typeof args.name === 'string' ? args.name.toLowerCase() : null;
      const items = COMPONENTS.filter((c) => (Number.isFinite(t) ? c.type === t : true) && (n ? c.name.toLowerCase() === n : true) && (Number.isFinite(t) || n));
      if (items.length === 0) return errText(`Component not found: ${JSON.stringify(args)}`);
      return jsonText(items.length === 1 ? items[0] : { matches: items });
    }
    case 'list_presets':
      return jsonText({ presets: Object.entries(PRESETS).map(([id, p]) => ({ id, name: p.name })) });
    case 'get_preset': {
      const key = String(args.name || '').toLowerCase();
      const preset = PRESETS[key] || Object.entries(PRESETS).find(([, p]) => p.name.toLowerCase() === key)?.[1];
      if (!preset) return errText(`Unknown preset "${args.name}". Available: ${Object.keys(PRESETS).join(', ')}`);
      return jsonText(preset.build());
    }
    case 'validate_circuit':
      return jsonText(validateCircuit(args.circuit));
    case 'create_circuit': {
      const circuit = normalizeCircuit({ name: args.name || 'Circuit', scopeIds: args.scopeIds || [], elements: args.elements });
      return jsonText(validateCircuit(circuit).circuit);
    }
    case 'simulate_circuit':
      return jsonText(await simulateCircuit(args));
    default:
      return errText(`Unknown tool: ${name}`);
  }
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function sendResult(id, result) {
  send({ jsonrpc: '2.0', id, result });
}
function sendError(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handle(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return sendResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    });
  }
  if (method === 'notifications/initialized' || method === 'initialized') return;
  if (method === 'ping') return sendResult(id, {});
  if (method === 'tools/list') return sendResult(id, { tools: TOOLS });
  if (method === 'tools/call') {
    try {
      const result = await callTool(params?.name, params?.arguments ?? {});
      return sendResult(id, result);
    } catch (e) {
      return sendResult(id, errText(e?.stack || e?.message || String(e)));
    }
  }
  if (id !== undefined) return sendError(id, -32601, `Method not found: ${method}`);
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  while (true) {
    // Support Content-Length framed messages
    if (buffer.startsWith('Content-Length:')) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      const headerEnd2 = buffer.indexOf('\n\n');
      const end = headerEnd !== -1 ? headerEnd + 4 : headerEnd2 !== -1 ? headerEnd2 + 2 : -1;
      if (end === -1) return;
      const header = buffer.slice(0, end);
      const m = header.match(/Content-Length:\s*(\d+)/i);
      if (!m) { buffer = buffer.slice(end); continue; }
      const len = Number(m[1]);
      if (buffer.length < end + len) return;
      const body = buffer.slice(end, end + len);
      buffer = buffer.slice(end + len);
      try { void handle(JSON.parse(body)); } catch (e) { console.error('[circuit-mcp] bad json', e); }
      continue;
    }
    const nl = buffer.indexOf('\n');
    if (nl === -1) return;
    const line = buffer.slice(0, nl).replace(/\r$/, '').trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    try { void handle(JSON.parse(line)); } catch (e) { console.error('[circuit-mcp] bad json', e); }
  }
});
process.stdin.on('end', () => process.exit(0));
console.error('[circuit-mcp] stdio server ready');
