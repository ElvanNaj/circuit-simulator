'use client';

import { useState } from 'react';
import { Check, Copy, Terminal, Bot } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

const CONFIG = `{
  "mcpServers": {
    "circuit-sim": {
      "command": "node",
      "args": ["/absolute/path/to/circuit-simulator/source/scripts/circuit-mcp.mjs"]
    }
  }
}`;

const TOOLS = [
  ['list_components', 'List component IDs, posts, defaults, edit fields'],
  ['get_component', 'Get one component by type ID or name'],
  ['list_presets', 'List built-in presets'],
  ['get_preset', 'Load a preset as .circuit.json'],
  ['validate_circuit', 'Validate/normalize a circuit JSON'],
  ['create_circuit', 'Build a .circuit.json from elements'],
  ['simulate_circuit', 'Run headless WASM simulation and return measurements'],
] as const;

function CopyBlock({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-md border border-border bg-background/60">
      <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
        <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-2 text-[11px]"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <pre className="max-w-full overflow-x-auto whitespace-pre-wrap break-words p-3 text-[11px] leading-5 text-foreground/90"><code>{value}</code></pre>
    </div>
  );
}

export function McpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-x-hidden overflow-y-auto border-border bg-card p-0 text-foreground">
        <div className="border-b border-border px-6 py-5 pr-12">
          <DialogHeader className="space-y-2 text-left">
            <DialogTitle className="flex items-center gap-2">
              <Bot size={18} className="text-brand" />
              MCP / AI Agent
            </DialogTitle>
            <DialogDescription>
              Connect an AI agent to CircuitSim through the local MCP stdio server. The agent can list components,
              build or validate <code>.circuit.json</code> files, and run headless WASM simulations.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-4 px-6 py-5">
          <CopyBlock label="Run server" value="npm run mcp" />
          <CopyBlock label="MCP client config (stdio)" value={CONFIG} />

          <div className="rounded-md border border-border bg-background/60">
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
              <Terminal size={13} className="text-muted-foreground" />
              <span className="text-[11px] font-medium text-muted-foreground">Available tools</span>
            </div>
            <div className="divide-y divide-border">
              {TOOLS.map(([name, desc]) => (
                <div key={name} className="grid grid-cols-1 gap-1 px-3 py-2 text-[11px] sm:grid-cols-[180px_1fr] sm:gap-3">
                  <code className="text-brand">{name}</code>
                  <span className="text-muted-foreground">{desc}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] leading-5 text-muted-foreground">
            OpenCode skill included in this repo: <code>.opencode/skills/circuit-sim/SKILL.md</code>.
            The MCP server uses the same circuit format and engine mapping as the simulator.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
