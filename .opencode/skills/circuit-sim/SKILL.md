---
name: circuit-sim
description: Use when an AI agent needs to create, edit, validate, or simulate CircuitSim circuits via the local MCP server or circuit JSON files.
---

# CircuitSim MCP / Circuit JSON Skill

Use this skill when working with the CircuitSim project (`source/`) or when an agent needs to build/simulate circuits programmatically.

## What exists

- Web app: Next.js simulator in `source/` (Rust/WASM engine).
- Circuit file format: `.circuit.json` (`format: "circuit-sim"`, `version: 1`).
- MCP server: `source/scripts/circuit-mcp.mjs` (stdio JSON-RPC MCP).

## Start the MCP server

From repo root:

```bash
node source/scripts/circuit-mcp.mjs
```

The server exposes tools:
- `list_components` — component catalog (type IDs, names, posts, defaults, edit fields).
- `get_component` — one component by name/type.
- `list_presets` — built-in preset names.
- `get_preset` — preset circuit as `.circuit.json` object.
- `validate_circuit` — validate a circuit JSON object/string.
- `simulate_circuit` — run headless WASM simulation and return node voltages / element outputs.
- `create_circuit` — build a circuit JSON from a compact element list.

## Circuit JSON shape

```json
{
  "format": "circuit-sim",
  "version": 1,
  "name": "My Circuit",
  "savedAt": "2026-01-01T00:00:00.000Z",
  "view": null,
  "scopeIds": [],
  "elements": [
    { "id": 1, "type": 2, "flags": 0, "posts": [[100,100]], "params": [] },
    { "id": 2, "type": 6, "flags": 0, "posts": [[100,100],[200,100]], "params": [0,5,0,0,0.5] }
  ]
}
```

Notes:
- `type` is the numeric engine/editor type ID (see `list_components`).
- `posts` are `[x,y]` points in canvas/grid coordinates; connected posts must share the exact same coordinate.
- `params` are per-component; missing trailing params use defaults.
- `flags` holds switch state / waveform / variant flags (`F_PNP=0x100`, `F_CT=0x200`).

## Key component IDs

| ID | Component | Posts | Default params |
|---:|---|---:|---|
| 1 | Wire | 2 | [] |
| 2 | Ground | 1 | [] |
| 3 | Resistor | 2 | [1000] |
| 4 | Capacitor | 2 | [1e-5, 0.001] |
| 5 | Inductor | 2 | [0.001, 0] |
| 6 | Voltage Source | 2 | [40,5,0,0,0.5] (freq, peak, offset, phase, duty) |
| 7 | Current Source | 2 | [0.01] |
| 8 | Voltage Rail | 1 | [5] |
| 9 | Switch | 2 | [0] (flags bit 1 = closed) |
| 10 | Potentiometer | 3 | [1000,0.5] |
| 11 | Lamp | 2 | [100] |
| 12 | Diode | 2 | [Is,0,0,N] |
| 15 | NPN/PNP Transistor | 3 | [100,1e-13] (PNP uses flags 0x100) |
| 33 | Transformer/CT | 4 | [L1,ratio,coupling] (CT uses flags 0x200) |
| 35 | Ammeter | 2 | [] |
| 36 | Voltmeter | 2 | [] |
| 103 | Generic IC (dummy) | 4 | [] |
| 104 | DC Battery | 2 | [0,voltage,0,0,0.5], flags 0 (mapped to Voltage Source) |

Use `list_components` for the full authoritative catalog.

## Simulation

`simulate_circuit` runs the real WASM engine headlessly. Input:
```json
{
  "circuit": { ...circuit json... },
  "timeMs": 20,
  "dtMaxUs": 5
}
```

Output includes:
- node voltages (by node index, and per-element post node mapping)
- per-element outputs `[vd, power, i0, i1, i2, i3, extra, spare]`
- element flags/state

For DC circuits, 5-20 ms is usually enough. For RC/transient, run long enough for the time constant.

## Practical rules

- Always include a Ground (type 2) connected to the reference node.
- Connect components by sharing exact post coordinates.
- Voltage Source waveform is selected by `flags & 0xff` (0=DC,1=AC,2=square,3=triangle,4=sawtooth,5=pulse).
- `T.PROBE_RED/BLACK` (101/102) and `T.BATTERY_DC` (104) are JS-only editor types; the simulator maps them before engine load. The MCP server applies the same mapping.
- Prefer `validate_circuit` before `simulate_circuit` when building circuits programmatically.

## MCP client config example

For an MCP client that launches stdio servers:

```json
{
  "mcpServers": {
    "circuit-sim": {
      "command": "node",
      "args": ["/absolute/path/to/circuit-simulator/source/scripts/circuit-mcp.mjs"]
    }
  }
}
```

Replace the path with the local checkout path.
