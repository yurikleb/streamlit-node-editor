import { useState, useRef, useCallback, useEffect } from "react";
import { Streamlit } from "streamlit-component-lib";

// ── Port type system (ComfyUI-style color coding) ─────────────────────────────
const PORT_TYPES = {
  RAW_DATA:  { color: "#4ade80", label: "Raw Data" },
  HP_SIGNAL: { color: "#a78bfa", label: "HP Signal" },
  LP_SIGNAL: { color: "#fb923c", label: "LP Signal" },
  SPIKES:    { color: "#facc15", label: "Spikes" },
  BURSTS:    { color: "#f43f5e", label: "Bursts" },
  CHANNELS:  { color: "#22d3ee", label: "Channels" },
  INT:       { color: "#3b82f6", label: "Integer" },
  FLOAT:     { color: "#e879f9", label: "Float" },
  STRING:    { color: "#d6b38a", label: "String" },
  BOOLEAN:   { color: "#a3e635", label: "Boolean" },
  ANY:       { color: "#9ca3af", label: "Any" },
};

// ── Utilities ─────────────────────────────────────────────────────────────────
let _id = 1;
const uid = () => `node_${_id++}`;

function makeNode(type, x, y, nodeDefs) {
  const def = nodeDefs[type] || { params: [] };
  return {
    id: uid(),
    type,
    x, y,
    width: 240,
    params: Object.fromEntries((def.params || []).map(p => [p.key, p.default ?? ""])),
    collapsed: false,
  };
}

function portHeight(index) { return 44 + index * 28; }
function nodeHeight(node, nodeDefs) {
  const def = nodeDefs[node.type] || { inputs: [], outputs: [], params: [] };
  if (node.collapsed) return 36;
  const portRows = Math.max(def.inputs.length, def.outputs.length);
  const paramH = def.params.reduce((sum, p) => sum + (p.type === "textarea" ? 60 : 34), 0);
  return 44 + portRows * 28 + paramH + 16;
}

function getPortPos(node, side, index) {
  const y = node.y + portHeight(index);
  const x = side === "output" ? node.x + node.width + 1 : node.x - 1;
  return { x, y };
}

function typesCompatible(a, b) {
  if (a === "ANY" || b === "ANY") return true;
  return a === b;
}

// ── Wire SVG path (cubic bezier) ─────────────────────────────────────────────
function wirePath(x1, y1, x2, y2) {
  const dx = Math.abs(x2 - x1) * 0.6 + 60;
  return `M ${x1} ${y1} C ${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
}

// ── Node component ─────────────────────────────────────────────────────────────
function GraphNode({ node, selected, wiring, onSelect, onDragStart,
  onPortMouseDown, onPortMouseUp, connections, nodeDefs, onParamChange,
  onParamBlur, onToggleCollapse }) {
  const def = nodeDefs[node.type] || { inputs: [], outputs: [], params: [], headerColor: "#71717a" };
  const h = nodeHeight(node, nodeDefs);

  const connectedInputs  = new Set(connections.filter(c => c.toNode === node.id).map(c => c.toPort));
  const connectedOutputs = new Set(connections.filter(c => c.fromNode === node.id).map(c => c.fromPort));

  return (
    <g transform={`translate(${node.x},${node.y})`}
      onMouseDown={e => { e.stopPropagation(); onDragStart(e, node.id); onSelect(node.id); }}>

      {/* Shadow */}
      <rect x={3} y={3} width={node.width} height={h} rx={8}
        fill="rgba(0,0,0,0.45)" />

      {/* Body */}
      <rect width={node.width} height={h} rx={8}
        fill={node.collapsed ? def.headerColor + "22" : "#13131f"}
        stroke={selected ? "white" : "rgba(255,255,255,0.12)"}
        strokeWidth={selected ? 1.5 : 1} />

      {/* Header */}
      <rect width={node.width} height={32} rx={8} ry={8} fill={def.headerColor} opacity={0.9} />
      <rect y={24} width={node.width} height={12} fill={def.headerColor} opacity={0.9} />

      {/* Title */}
      <text x={10} y={21} fontFamily="'Fira Code', monospace" fontSize={12}
        fontWeight={600} fill="rgba(0,0,0,0.85)" style={{ userSelect: "none", pointerEvents: "none" }}>
        {node.type}
      </text>

      {/* Collapse toggle */}
      <text x={node.width - 16} y={21} fontFamily="monospace" fontSize={12}
        fill="rgba(0,0,0,0.6)" style={{ cursor: "pointer", userSelect: "none" }}
        onMouseDown={e => { e.stopPropagation(); }}
        onClick={e => {
          e.stopPropagation();
          onToggleCollapse(node.id);
        }}>
        {node.collapsed ? "+" : "−"}
      </text>

      {!node.collapsed && (
        <>
          {/* Input ports */}
          {def.inputs.map((port, i) => {
            const relY = 44 + i * 28;
            const c = PORT_TYPES[port.type]?.color ?? "#71717a";
            const isConn = connectedInputs.has(i);
            return (
              <g key={`in-${i}`}>
                <circle cx={-1} cy={relY} r={5.5}
                  fill={isConn ? c : "#13131f"} stroke={c} strokeWidth={2}
                  style={{ cursor: "crosshair" }}
                  onMouseDown={e => { e.stopPropagation(); onPortMouseDown(e, node.id, "input", i, port.type); }}
                  onMouseUp={e => { e.stopPropagation(); onPortMouseUp(e, node.id, "input", i, port.type); }}
                />
                <text x={14} y={relY + 4} fontFamily="'Fira Code', monospace"
                  fontSize={10} fill={c} style={{ userSelect: "none", pointerEvents: "none" }}>
                  {port.name}
                </text>
              </g>
            );
          })}

          {/* Output ports */}
          {def.outputs.map((port, i) => {
            const relY = 44 + i * 28;
            const c = PORT_TYPES[port.type]?.color ?? "#71717a";
            const isConn = connectedOutputs.has(i);
            return (
              <g key={`out-${i}`}>
                <circle cx={node.width + 1} cy={relY} r={5.5}
                  fill={isConn ? c : "#13131f"} stroke={c} strokeWidth={2}
                  style={{ cursor: "crosshair" }}
                  onMouseDown={e => { e.stopPropagation(); onPortMouseDown(e, node.id, "output", i, port.type); }}
                  onMouseUp={e => { e.stopPropagation(); onPortMouseUp(e, node.id, "output", i, port.type); }}
                />
                <text x={node.width - 14} y={relY + 4} fontFamily="'Fira Code', monospace"
                  fontSize={10} fill={c} textAnchor="end"
                  style={{ userSelect: "none", pointerEvents: "none" }}>
                  {port.name}
                </text>
              </g>
            );
          })}

          {/* Params */}
          {def.params.map((param, i, arr) => {
            const baseY = 44 + Math.max(def.inputs.length, def.outputs.length) * 28
              + arr.slice(0, i).reduce((s, p) => s + (p.type === "textarea" ? 60 : 34), 0) + 8;
            const fHeight = param.type === "textarea" ? 56 : 30;
            return (
              <foreignObject key={param.key} x={8} y={baseY} width={node.width - 16} height={fHeight}
                style={{ pointerEvents: "all" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <label style={{ fontFamily: "'Fira Code', monospace", fontSize: 9, color: "#64748b",
                    minWidth: 52, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    {param.label}
                  </label>
                  {param.type === "file" ? (
                    <input
                      type="file"
                      accept={param.accept}
                      onChange={e => {
                        e.stopPropagation();
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => onParamChange(node.id, param.key, {
                          name: file.name,
                          type: file.type,
                          size: file.size,
                          lastModified: file.lastModified,
                          dataUrl: reader.result,
                        });
                        reader.readAsDataURL(file);
                      }}
                      onClick={e => e.stopPropagation()}
                      style={{ flex: 1, minWidth: 0, color: "#94a3b8", fontSize: 9 }}
                    />
                  ) : param.type === "boolean" ? (
                    <input
                      type="checkbox"
                      checked={Boolean(node.params[param.key])}
                      onChange={e => {
                        e.stopPropagation();
                        onParamChange(node.id, param.key, e.target.checked);
                      }}
                      onClick={e => e.stopPropagation()}
                      style={{ width: 14, height: 14, accentColor: "#818cf8" }}
                    />
                  ) : param.type === "select" ? (
                    <select
                      value={node.params[param.key] ?? ""}
                      onChange={e => {
                        e.stopPropagation();
                        onParamChange(node.id, param.key, e.target.value);
                      }}
                      onClick={e => e.stopPropagation()}
                      style={{ flex: 1, background: "#0f0f1a", border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: 4, color: "#e2e8f0", fontFamily: "'Fira Code', monospace",
                        fontSize: 10, padding: "2px 4px", outline: "none" }}>
                      {param.options.map(o => <option key={o}>{o}</option>)}
                    </select>
                  ) : param.type === "textarea" ? (
                    <textarea rows={2}
                      value={node.params[param.key] ?? ""}
                      onChange={e => {
                        e.stopPropagation();
                        onParamChange(node.id, param.key, e.target.value);
                      }}
                      onClick={e => e.stopPropagation()}
                      style={{ flex: 1, background: "#0f0f1a", border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: 4, color: "#e2e8f0", fontFamily: "'Fira Code', monospace",
                        fontSize: 10, padding: "2px 4px", outline: "none", resize: "none" }} />
                  ) : (
                    <input type={param.type === "float" || param.type === "int" ? "number" : "text"}
                      value={node.params[param.key] ?? ""}
                      onChange={e => {
                        e.stopPropagation();
                        onParamChange(node.id, param.key, e.target.value);
                      }}
                      onBlur={e => onParamBlur(node, param, e.target.value)}
                      step={param.type === "float" ? 0.1 : 1}
                      onClick={e => e.stopPropagation()}
                      style={{ flex: 1, background: "#0f0f1a", border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: 4, color: "#e2e8f0", fontFamily: "'Fira Code', monospace",
                        fontSize: 10, padding: "2px 4px", outline: "none" }} />
                  )}
                </div>
              </foreignObject>
            );
          })}
        </>
      )}
    </g>
  );
}

// ── Main Editor ───────────────────────────────────────────────────────────────
export default function NodeEditor() {
  const [nodeDefs, setNodeDefs] = useState({});
  const [nodes, setNodes] = useState([]);

  const [connections, setConnections] = useState([]);

  const [selected, setSelected] = useState(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [wiring, setWiring] = useState(null); // { fromNode, fromPort, fromSide, fromType, x, y }
  const [wirePos, setWirePos] = useState({ x: 0, y: 0 });
  const [contextMenu, setContextMenu] = useState(null); // { x, y }
  const [palette, setPalette] = useState(false);
  const [paletteSearch, setPaletteSearch] = useState("");
  const svgRef = useRef(null);

  // Interaction refs (avoid re-renders during drag)
  const dragNodeRef = useRef(null);   // { id, offsetX, offsetY }
  const panDragRef = useRef(null);    // { startX, startY }
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const rafRef = useRef(null);
  useEffect(() => { panRef.current = pan; }, [pan]);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  // ── Streamlit lifecycle ──────────────────────────────────────────────────
  const readyRef = useRef(false);

  useEffect(() => {
    const onRender = (event) => {
      const args = event.detail.args || {};
      if (!readyRef.current) {
        const defs = args.node_defs || {};
        setNodeDefs(defs);
        setNodes((args.initial_nodes || []).map(n => ({
            ...makeNode(n.type, n.x, n.y, defs),
            id: n.id,
            params: n.params || {},
          })));
        setConnections(args.initial_connections || []);
        readyRef.current = true;
      }
      Streamlit.setFrameHeight(args.height || 700);
    };
    Streamlit.events.addEventListener(Streamlit.RENDER_EVENT, onRender);
    Streamlit.setComponentReady();
    return () => Streamlit.events.removeEventListener(Streamlit.RENDER_EVENT, onRender);
  }, []);

  useEffect(() => {
    if (readyRef.current) {
      Streamlit.setComponentValue({
        nodes: nodes.map(n => ({ id: n.id, type: n.type, x: n.x, y: n.y, params: n.params })),
        connections,
        selectedNodeId: selected,
      });
    }
  }, [nodes, connections, selected]);

  useEffect(() => { Streamlit.setFrameHeight(); });

  // ── SVG coordinate helpers ──────────────────────────────────────────────────
  const svgPoint = useCallback((e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const p = panRef.current, z = zoomRef.current;
    return {
      x: (e.clientX - rect.left - p.x) / z,
      y: (e.clientY - rect.top  - p.y) / z,
    };
  }, []);

  const svgRaw = useCallback((e) => {
    const rect = svgRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  // ── Drag node ──────────────────────────────────────────────────────────────
  const handleNodeDragStart = useCallback((e, id) => {
    if (wiring) return;
    const pt = svgPoint(e);
    const node = nodes.find(n => n.id === id);
    dragNodeRef.current = { id, offsetX: pt.x - node.x, offsetY: pt.y - node.y };
  }, [nodes, svgPoint, wiring]);

  // ── Pan canvas ────────────────────────────────────────────────────────────
  const handleCanvasMouseDown = useCallback((e) => {
    if (e.button === 1 || e.button === 2 || (e.button === 0 && !wiring)) {
      if (e.button !== 2) {
        setIsPanning(true);
        panDragRef.current = { startX: e.clientX - panRef.current.x, startY: e.clientY - panRef.current.y };
      }
      setSelected(null);
    }
  }, [wiring]);

  // ── Mouse move (rAF-throttled) ─────────────────────────────────────────────
  const handleMouseMove = useCallback((e) => {
    const cx = e.clientX, cy = e.clientY;

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (dragNodeRef.current) {
        const rect = svgRef.current.getBoundingClientRect();
        const p = panRef.current, z = zoomRef.current;
        const ptx = (cx - rect.left - p.x) / z;
        const pty = (cy - rect.top  - p.y) / z;
        const d = dragNodeRef.current;
        setNodes(ns => ns.map(n => n.id === d.id
          ? { ...n, x: ptx - d.offsetX, y: pty - d.offsetY }
          : n
        ));
      }
      if (panDragRef.current) {
        const newPan = { x: cx - panDragRef.current.startX, y: cy - panDragRef.current.startY };
        panRef.current = newPan;
        setPan(newPan);
      }
      if (wiring) {
        const rect = svgRef.current.getBoundingClientRect();
        setWirePos({ x: cx - rect.left, y: cy - rect.top });
      }
    });
  }, [wiring]);

  const handleMouseUp = useCallback(() => {
    dragNodeRef.current = null;
    panDragRef.current = null;
    setIsPanning(false);
    if (wiring) setWiring(null);
  }, [wiring]);

  // ── Zoom ──────────────────────────────────────────────────────────────────
  const handleWheel = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom(z => Math.max(0.2, Math.min(3, z * delta)));
  }, []);

  // ── Port interactions ──────────────────────────────────────────────────────
  const handlePortMouseDown = useCallback((e, nodeId, side, portIndex, portType) => {
    const raw = svgRaw(e);
    setWiring({ fromNode: nodeId, fromPort: portIndex, fromSide: side, fromType: portType });
    setWirePos(raw);
  }, [svgRaw]);

  const handlePortMouseUp = useCallback((e, nodeId, side, portIndex, portType) => {
    if (!wiring) return;
    // Must connect output → input
    const isOutputToInput = wiring.fromSide === "output" && side === "input";
    const isInputToOutput = wiring.fromSide === "input"  && side === "output";
    if (!(isOutputToInput || isInputToOutput)) { setWiring(null); return; }
    if (wiring.fromNode === nodeId) { setWiring(null); return; }
    if (!typesCompatible(wiring.fromType, portType)) { setWiring(null); return; }

    const fromNode = isOutputToInput ? wiring.fromNode : nodeId;
    const fromPort = isOutputToInput ? wiring.fromPort : portIndex;
    const toNode   = isOutputToInput ? nodeId : wiring.fromNode;
    const toPort   = isOutputToInput ? portIndex : wiring.fromPort;

    setConnections(cs => [
      ...cs.filter(c => !(c.toNode === toNode && c.toPort === toPort)), // replace existing input conn
      { id: `w${Date.now()}`, fromNode, fromPort, toNode, toPort },
    ]);
    setWiring(null);
  }, [wiring]);

  // ── Context menu (right-click canvas) ────────────────────────────────────
  const handleContextMenu = useCallback((e) => {
    e.preventDefault();
    const raw = svgRaw(e);
    setContextMenu({ x: e.clientX, y: e.clientY, svgX: raw.x, svgY: raw.y });
  }, [svgRaw]);

  // ── Add node ──────────────────────────────────────────────────────────────
  const addNode = useCallback((type, rawX, rawY) => {
    const pt = {
      x: (rawX - pan.x) / zoom,
      y: (rawY - pan.y) / zoom,
    };
    setNodes(ns => [...ns, makeNode(type, pt.x - 120, pt.y - 18, nodeDefs)]);
    setContextMenu(null);
    setPalette(false);
  }, [nodeDefs, pan, zoom]);

  const handleParamChange = useCallback((nodeId, key, value) => {
    setNodes(ns => ns.map(n => n.id === nodeId
      ? { ...n, params: { ...n.params, [key]: value } }
      : n
    ));
  }, []);

  const handleParamBlur = useCallback((node, param, value) => {
    if ((param.type !== "int" && param.type !== "float") || value === "") return;
    const parsed = param.type === "int" ? Number.parseInt(value, 10) : Number.parseFloat(value);
    if (Number.isFinite(parsed)) handleParamChange(node.id, param.key, parsed);
  }, [handleParamChange]);

  const handleToggleCollapse = useCallback((nodeId) => {
    setNodes(ns => ns.map(n => n.id === nodeId
      ? { ...n, collapsed: !n.collapsed }
      : n
    ));
  }, []);

  // ── Delete selected node ──────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e) => {
      const target = e.target;
      const isEditing = target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || target instanceof HTMLSelectElement
        || target.isContentEditable;
      if ((e.key === "Delete" || e.key === "Backspace") && selected && !isEditing) {
        setNodes(ns => ns.filter(n => n.id !== selected));
        setConnections(cs => cs.filter(c => c.fromNode !== selected && c.toNode !== selected));
        setSelected(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selected]);

  // ── Wire geometry ─────────────────────────────────────────────────────────
  const getWireEndpoints = (conn) => {
    const fromNode = nodes.find(n => n.id === conn.fromNode);
    const toNode   = nodes.find(n => n.id === conn.toNode);
    if (!fromNode || !toNode) return null;
    const from = getPortPos(fromNode, "output", conn.fromPort);
    const to   = getPortPos(toNode,   "input",  conn.toPort);
    return { from, to };
  };

  const getWireColor = (conn) => {
    const fromNode = nodes.find(n => n.id === conn.fromNode);
    if (!fromNode) return "#71717a";
    const def = nodeDefs[fromNode.type];
    if (!def) return "#71717a";
    const port = def.outputs[conn.fromPort];
    return PORT_TYPES[port?.type]?.color ?? "#71717a";
  };

  // ── Filtered palette ──────────────────────────────────────────────────────
  const filteredDefs = Object.entries(nodeDefs).filter(([name]) =>
    name.toLowerCase().includes(paletteSearch.toLowerCase())
  );
  const categories = [...new Set(filteredDefs.map(([, d]) => d.category))];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 4px; }
        select option { background: #0f0f1a; }
      `}</style>

      <div style={{ width: "100vw", height: "100vh", background: "#080810", overflow: "hidden",
        overscrollBehavior: "none",
        fontFamily: "'Fira Code', monospace", position: "relative", userSelect: "none" }}>

        {/* ── Toolbar ───────────────────────────────────────────────────── */}
        <div style={{ position: "absolute", top: 10, right: 12,
          display: "flex", gap: 6, zIndex: 100, alignItems: "center" }}>
          <div style={{ background: "rgba(15,15,26,0.85)", border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 8, padding: "5px 10px", display: "flex", gap: 8, alignItems: "center",
            backdropFilter: "blur(8px)" }}>
            <button onClick={() => { setPalette(p => !p); setContextMenu(null); }} style={{
              background: palette ? "rgba(99,102,241,0.3)" : "rgba(255,255,255,0.05)",
              border: `1px solid ${palette ? "rgba(99,102,241,0.5)" : "rgba(255,255,255,0.1)"}`,
              borderRadius: 5, color: palette ? "#818cf8" : "#94a3b8",
              padding: "3px 10px", cursor: "pointer", fontSize: 10, letterSpacing: "0.05em"
            }}>+ ADD</button>
            <div style={{ width: 1, height: 14, background: "rgba(255,255,255,0.08)" }} />
            <span style={{ fontSize: 10, color: "#475569" }}>{Math.round(zoom * 100)}%</span>
            <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); panRef.current = { x: 0, y: 0 }; zoomRef.current = 1; }}
              style={{ background: "none", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 4,
                color: "#475569", padding: "2px 6px", cursor: "pointer", fontSize: 9 }}>RESET</button>
          </div>
        </div>

        {/* ── Node palette ──────────────────────────────────────────────── */}
        {palette && (
          <div style={{ position: "absolute", top: 60, left: 20, width: 220,
            background: "rgba(13,13,25,0.98)", border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 12, zIndex: 200, overflow: "hidden", boxShadow: "0 16px 48px rgba(0,0,0,0.6)" }}>
            <div style={{ padding: "10px 12px 8px" }}>
              <input autoFocus value={paletteSearch} onChange={e => setPaletteSearch(e.target.value)}
                placeholder="Search nodes…"
                style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 6, color: "#e2e8f0", fontFamily: "'Fira Code', monospace", fontSize: 11,
                  padding: "6px 10px", outline: "none" }} />
            </div>
            <div style={{ maxHeight: 400, overflowY: "auto", paddingBottom: 8 }}>
              {categories.map(cat => (
                <div key={cat}>
                  <div style={{ padding: "4px 12px 2px", fontSize: 9, color: "#475569",
                    letterSpacing: "0.15em", textTransform: "uppercase" }}>{cat}</div>
                  {filteredDefs.filter(([, d]) => d.category === cat).map(([name, def]) => (
                    <div key={name} onClick={() => addNode(name, window.innerWidth / 2, window.innerHeight / 2)}
                      style={{ padding: "6px 12px", cursor: "pointer", display: "flex",
                        alignItems: "center", gap: 8, transition: "background 0.1s" }}
                      onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.05)"}
                      onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                      <div style={{ width: 8, height: 8, borderRadius: 2, background: def.headerColor, flexShrink: 0 }} />
                      <span style={{ fontSize: 11, color: "#cbd5e1" }}>{name}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Port type legend ──────────────────────────────────────────── */}
        <div style={{ position: "absolute", bottom: 16, left: 16, zIndex: 100,
          background: "rgba(13,13,25,0.9)", border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 8, padding: "8px 12px", display: "flex", gap: 12, flexWrap: "wrap", maxWidth: 800 }}>
          {Object.entries(PORT_TYPES).filter(([k]) => k !== "ANY").map(([k, v]) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: v.color }} />
              <span style={{ fontSize: 9, color: "#475569", letterSpacing: "0.05em" }}>{k}</span>
            </div>
          ))}
        </div>

        {/* ── Context menu ─────────────────────────────────────────────── */}
        {contextMenu && (
          <div style={{ position: "fixed", left: contextMenu.x, top: contextMenu.y,
            background: "rgba(13,13,25,0.98)", border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 10, zIndex: 300, overflow: "hidden", minWidth: 200,
            boxShadow: "0 16px 48px rgba(0,0,0,0.6)" }}
            onMouseLeave={() => setContextMenu(null)}>
            <div style={{ padding: "6px 12px 4px", fontSize: 9, color: "#475569", letterSpacing: "0.15em" }}>
              ADD NODE
            </div>
            {Object.entries(nodeDefs).map(([name, def]) => (
              <div key={name}
                onClick={() => addNode(name, contextMenu.svgX, contextMenu.svgY)}
                style={{ padding: "6px 14px", cursor: "pointer", fontSize: 11, color: "#cbd5e1",
                  display: "flex", alignItems: "center", gap: 8 }}
                onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.06)"}
                onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                <div style={{ width: 8, height: 8, borderRadius: 2, background: def.headerColor, flexShrink: 0 }} />
                {name}
              </div>
            ))}
          </div>
        )}

        {/* ── Canvas SVG ───────────────────────────────────────────────── */}
        <svg ref={svgRef} width="100%" height="100%"
          style={{ cursor: isPanning ? "grabbing" : wiring ? "crosshair" : "default" }}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onWheel={handleWheel}
          onContextMenu={handleContextMenu}
          onClick={() => setContextMenu(null)}>

          <defs>
            <pattern id="grid" width={40 * zoom} height={40 * zoom} patternUnits="userSpaceOnUse"
              x={pan.x % (40 * zoom)} y={pan.y % (40 * zoom)}>
              <path d={`M ${40 * zoom} 0 L 0 0 0 ${40 * zoom}`}
                fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth={1} />
            </pattern>
          </defs>

          {/* Grid background */}
          <rect width="100%" height="100%" fill="url(#grid)" />

          <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>

            {/* Connections */}
            {connections.map(conn => {
              const pts = getWireEndpoints(conn);
              if (!pts) return null;
              const color = getWireColor(conn);
              return (
                <path key={conn.id}
                  d={wirePath(pts.from.x, pts.from.y, pts.to.x, pts.to.y)}
                  fill="none" stroke={color} strokeWidth={2.5} strokeOpacity={0.85}
                  style={{ cursor: "pointer" }}
                  onClick={e => { e.stopPropagation(); setConnections(cs => cs.filter(c => c.id !== conn.id)); }}
                />
              );
            })}

            {/* Nodes */}
            {nodes.map(node => (
              <GraphNode key={node.id} node={node}
                selected={selected === node.id}
                wiring={wiring}
                connections={connections}
                nodeDefs={nodeDefs}
                onParamChange={handleParamChange}
                onParamBlur={handleParamBlur}
                onToggleCollapse={handleToggleCollapse}
                onSelect={setSelected}
                onDragStart={handleNodeDragStart}
                onPortMouseDown={handlePortMouseDown}
                onPortMouseUp={handlePortMouseUp}
              />
            ))}
          </g>

          {/* Live wire being dragged */}
          {wiring && (() => {
            const fromNode = nodes.find(n => n.id === wiring.fromNode);
            if (!fromNode) return null;
            const from = getPortPos(fromNode, wiring.fromSide, wiring.fromPort);
            const fx = from.x * zoom + pan.x;
            const fy = from.y * zoom + pan.y;
            const color = PORT_TYPES[wiring.fromType]?.color ?? "#71717a";
            return (
              <path d={wirePath(fx, fy, wirePos.x, wirePos.y)}
                fill="none" stroke={color} strokeWidth={2.5} strokeOpacity={0.7}
                strokeDasharray="6 3" />
            );
          })()}
        </svg>
      </div>
    </>
  );
}
