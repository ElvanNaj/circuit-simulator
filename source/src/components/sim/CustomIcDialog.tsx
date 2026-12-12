'use client';

import { useMemo, useRef, useState } from 'react';
import { Download, Plus, Trash2, Upload, Cpu } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { CustomIcDef, CustomIcPin } from '@/lib/circuit/file-format';

const GRID = 20;

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function clamp(n: number, a: number, b: number) { return Math.max(a, Math.min(b, n)); }

type Side = 'left' | 'right' | 'top' | 'bottom';
interface PinRow { id: string; name: string; side: Side; }

function autoLayout(name: string, description: string, rows: PinRow[], internalCircuit: unknown | undefined): CustomIcDef {
  const bySide: Record<Side, PinRow[]> = { left: [], right: [], top: [], bottom: [] };
  for (const r of rows) bySide[r.side].push(r);
  const vCount = Math.max(bySide.left.length, bySide.right.length, 1);
  const hCount = Math.max(bySide.top.length, bySide.bottom.length, 1);
  // size in grid units
  const width = Math.max(120, (hCount + 1) * GRID * 2);
  const height = Math.max(80, (vCount + 1) * GRID * 2);
  const pins: CustomIcPin[] = [];
  const place = (side: Side, list: PinRow[]) => {
    list.forEach((r, i) => {
      if (side === 'left') {
        const y = Math.round(((i + 1) * height) / (list.length + 1) / GRID) * GRID;
        pins.push({ id: r.id, name: r.name || `P${pins.length + 1}`, x: 0, y });
      } else if (side === 'right') {
        const y = Math.round(((i + 1) * height) / (list.length + 1) / GRID) * GRID;
        pins.push({ id: r.id, name: r.name || `P${pins.length + 1}`, x: width, y });
      } else if (side === 'top') {
        const x = Math.round(((i + 1) * width) / (list.length + 1) / GRID) * GRID;
        pins.push({ id: r.id, name: r.name || `P${pins.length + 1}`, x, y: 0 });
      } else {
        const x = Math.round(((i + 1) * width) / (list.length + 1) / GRID) * GRID;
        pins.push({ id: r.id, name: r.name || `P${pins.length + 1}`, x, y: height });
      }
    });
  };
  place('left', bySide.left);
  place('right', bySide.right);
  place('top', bySide.top);
  place('bottom', bySide.bottom);
  const def: CustomIcDef = {
    kind: 'circuit-sim-custom-ic',
    version: 1,
    name: name.trim() || 'Custom IC',
    width, height, pins,
  };
  if (description.trim()) def.description = description.trim();
  if (internalCircuit !== undefined) def.internalCircuit = internalCircuit;
  return def;
}

function downloadJson(def: CustomIcDef) {
  const blob = new Blob([JSON.stringify(def, null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const slug = def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-ic';
  a.download = `${slug}.ic.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function CustomIcDialog({
  open,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSave: (def: CustomIcDef) => void;
}) {
  const [name, setName] = useState('ESP32 (dummy)');
  const [description, setDescription] = useState('Custom placeholder IC');
  const [rows, setRows] = useState<PinRow[]>([
    { id: uid(), name: '3V3', side: 'left' },
    { id: uid(), name: 'GND', side: 'left' },
    { id: uid(), name: 'IO0', side: 'left' },
    { id: uid(), name: 'TX', side: 'right' },
    { id: uid(), name: 'RX', side: 'right' },
    { id: uid(), name: 'EN', side: 'right' },
  ]);
  const [internalCircuit, setInternalCircuit] = useState<unknown | undefined>(undefined);
  const [internalName, setInternalName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const def = useMemo(() => autoLayout(name, description, rows, internalCircuit), [name, description, rows, internalCircuit]);

  const addPin = (side: Side) => {
    if (rows.length >= 24) return;
    setRows((r) => [...r, { id: uid(), name: `P${r.length + 1}`, side }]);
  };
  const removePin = (id: string) => setRows((r) => r.filter((x) => x.id !== id));
  const updatePin = (id: string, patch: Partial<PinRow>) =>
    setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const loadInternal = async (file: File) => {
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      setInternalCircuit(json);
      setInternalName(file.name);
    } catch {
      // ignore bad file
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl border-border bg-card text-foreground">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Cpu size={18} className="text-brand" />Create Custom IC</DialogTitle>
          <DialogDescription>
            Buat IC custom (placeholder/dummy) dengan pinout sendiri. Bisa disimpan sebagai JSON lalu di-import lagi.
            Rangkaian internal bisa disimpan sebagai data di dalam file (opsional, tidak disimulasikan sebagai subcircuit).
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-[1fr_260px]">
          <div className="space-y-3">
            <div className="grid gap-2">
              <label className="text-xs text-muted-foreground">Nama IC</label>
              <input className="h-9 rounded-md border border-border bg-background px-3 text-sm" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <label className="text-xs text-muted-foreground">Deskripsi (opsional)</label>
              <input className="h-9 rounded-md border border-border bg-background px-3 text-sm" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>

            <div className="rounded-md border border-border">
              <div className="flex items-center justify-between border-b border-border px-3 py-2">
                <span className="text-xs font-medium text-muted-foreground">Pinout ({rows.length}/24)</span>
                <div className="flex gap-1">
                  {(['left','right','top','bottom'] as Side[]).map((side) => (
                    <Button key={side} size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => addPin(side)}>
                      <Plus size={11} /> {side}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="max-h-56 overflow-auto divide-y divide-border">
                {rows.map((r, i) => (
                  <div key={r.id} className="grid grid-cols-[1fr_100px_32px] items-center gap-2 px-3 py-1.5">
                    <input className="h-7 rounded border border-border bg-background px-2 text-xs" value={r.name} onChange={(e) => updatePin(r.id, { name: e.target.value.slice(0, 12) })} placeholder={`Pin ${i+1}`} />
                    <select className="h-7 rounded border border-border bg-background px-2 text-xs" value={r.side} onChange={(e) => updatePin(r.id, { side: e.target.value as Side })}>
                      <option value="left">left</option>
                      <option value="right">right</option>
                      <option value="top">top</option>
                      <option value="bottom">bottom</option>
                    </select>
                    <button className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-destructive" onClick={() => removePin(r.id)} title="Hapus pin">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                {rows.length === 0 && <div className="px-3 py-4 text-xs text-muted-foreground">Belum ada pin. Tambahkan pin dari tombol sisi.</div>}
              </div>
            </div>

            <div className="rounded-md border border-border bg-background/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-muted-foreground">Rangkaian internal (opsional)</div>
                  <div className="text-[11px] text-muted-foreground">
                    {internalName ? `Tersimpan: ${internalName}` : 'Belum ada. Bisa attach file .circuit.json sebagai isi IC.'}
                  </div>
                </div>
                <div className="flex gap-2">
                  <input ref={fileRef} type="file" accept=".json,.circuit.json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadInternal(f); e.target.value=''; }} />
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => fileRef.current?.click()}><Upload size={12} />Attach</Button>
                  {internalCircuit !== undefined && <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => { setInternalCircuit(undefined); setInternalName(null); }}>Clear</Button>}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-md border border-border bg-background/50 p-3">
              <div className="mb-2 text-xs font-medium text-muted-foreground">Preview</div>
              <svg viewBox={`-10 -10 ${def.width + 20} ${def.height + 20}`} className="w-full rounded bg-muted/30">
                <rect x={0} y={0} width={def.width} height={def.height} rx={4} fill="none" stroke="currentColor" strokeWidth={2} />
                {def.pins.map((p) => (
                  <g key={p.id}>
                    <circle cx={p.x} cy={p.y} r={3} fill="currentColor" />
                    <text x={p.x === 0 ? 6 : p.x === def.width ? def.width - 6 : p.x} y={p.y === 0 ? 12 : p.y === def.height ? def.height - 8 : p.y + 3}
                      fontSize={9} textAnchor={p.x === def.width ? 'end' : p.x === 0 ? 'start' : 'middle'} fill="currentColor">{p.name}</text>
                  </g>
                ))}
                <text x={def.width/2} y={def.height/2} fontSize={12} textAnchor="middle" fill="currentColor">{def.name}</text>
                <text x={def.width/2} y={def.height/2 + 14} fontSize={8} textAnchor="middle" fill="currentColor" opacity={0.6}>CUSTOM</text>
              </svg>
              <div className="mt-2 text-[10px] text-muted-foreground">{def.pins.length} pin · {def.width}×{def.height}</div>
            </div>

            <div className="flex flex-col gap-2">
              <Button className="gap-2" onClick={() => { onSave(def); onOpenChange(false); }} disabled={def.pins.length < 1}>
                <Cpu size={14} /> Simpan ke palette
              </Button>
              <Button variant="outline" className="gap-2" onClick={() => downloadJson(def)} disabled={def.pins.length < 1}>
                <Download size={14} /> Download JSON
              </Button>
            </div>
            <p className="text-[10px] leading-4 text-muted-foreground">
              Catatan: custom IC saat ini disimulasikan sebagai placeholder (pin tidak terhubung internal), cocok untuk dummy/footprint. Rangkaian internal disimpan di file untuk referensi.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
