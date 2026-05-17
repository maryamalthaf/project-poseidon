import { useState, useEffect, useRef, useCallback } from "react";

const SEED = 42;
const LAT_MIN = 5, LAT_MAX = 25, LON_MIN = 108, LON_MAX = 130;
const NUM_LEGIT = 100, NUM_SPOOFED = 20, TIMESTEPS = 24;
const THRESHOLD_KM = 10;

function seededRand(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 4294967296;
  };
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

function threatTier(d) {
  if (d < 5) return { label: "CLEAN", color: "#1D9E75", bg: "#E1F5EE" };
  if (d < 15) return { label: "LOW", color: "#639922", bg: "#EAF3DE" };
  if (d < 40) return { label: "MEDIUM", color: "#BA7517", bg: "#FAEEDA" };
  if (d < 80) return { label: "HIGH", color: "#D85A30", bg: "#FAECE7" };
  return { label: "CRITICAL", color: "#E24B4A", bg: "#FCEBEB" };
}

function generateDataset() {
  const rng = seededRand(SEED);
  const vessels = [];
  const spoofMethods = ["GPS Jammer", "AIS Transponder Hack", "Signal Replay", "Fake MMSI"];
  const flagStates = ["CHN", "VNM", "PHL", "IDN", "TWN", "KOR"];
  const vesselTypes = ["Fishing", "Trawler", "Longliner", "Cargo", "Tanker"];

  for (let i = 0; i < NUM_LEGIT + NUM_SPOOFED; i++) {
    const isSpoofed = i >= NUM_LEGIT;
    const spoofOffset = isSpoofed ? 15 + rng() * 65 : 0;
    const startLat = LAT_MIN + 1 + rng() * (LAT_MAX - LAT_MIN - 2);
    const startLon = LON_MIN + 1 + rng() * (LON_MAX - LON_MIN - 2);

    let spAnchorLat = startLat, spAnchorLon = startLon;
    if (isSpoofed) {
      const bearing = rng() * 360;
      const dLat = (spoofOffset / 6371) * Math.cos((bearing * Math.PI) / 180);
      const dLon = (spoofOffset / 6371) * Math.sin((bearing * Math.PI) / 180);
      spAnchorLat = Math.max(LAT_MIN, Math.min(LAT_MAX, startLat + (dLat * 180) / Math.PI));
      spAnchorLon = Math.max(LON_MIN, Math.min(LON_MAX, startLon + (dLon * 180) / Math.PI));
    }

    const trajectory = [];
    let trueLat = startLat, trueLon = startLon;
    const baseSpeed = 1 + rng() * 3;
    const baseBearing = rng() * 360;

    for (let t = 0; t < TIMESTEPS; t++) {
      const speed = Math.max(0, baseSpeed + (rng() - 0.5));
      const bearing = baseBearing + (rng() - 0.5) * 30;
      const distKm = speed * 1.852;
      const dLat = (distKm / 6371) * Math.cos((bearing * Math.PI) / 180);
      const dLon = (distKm / 6371) * Math.sin((bearing * Math.PI) / 180);
      trueLat = Math.max(LAT_MIN, Math.min(LAT_MAX, trueLat + (dLat * 180) / Math.PI + (rng() - 0.5) * 0.002));
      trueLon = Math.max(LON_MIN, Math.min(LON_MAX, trueLon + (dLon * 180) / Math.PI + (rng() - 0.5) * 0.002));

      const satLat = trueLat + (rng() - 0.5) * 0.001;
      const satLon = trueLon + (rng() - 0.5) * 0.001;

      let aisLat, aisLon;
      if (isSpoofed) {
        aisLat = spAnchorLat + (rng() - 0.5) * 0.016;
        aisLon = spAnchorLon + (rng() - 0.5) * 0.016;
      } else {
        aisLat = trueLat + (rng() - 0.5) * 0.002;
        aisLon = trueLon + (rng() - 0.5) * 0.002;
      }

      const disc = haversine(aisLat, aisLon, satLat, satLon);
      trajectory.push({ t, aisLat, aisLon, satLat, satLon, disc });
    }

    const avgDisc = trajectory.reduce((s, r) => s + r.disc, 0) / TIMESTEPS;
    vessels.push({
      id: `V${String(i + 1).padStart(4, "0")}`,
      mmsi: 400000000 + i * 1000 + Math.floor(rng() * 999),
      name: `MV-${isSpoofed ? "PHANTOM" : "LEGIT"}-${String(i + 1).padStart(3, "0")}`,
      type: isSpoofed
        ? ["Fishing","Trawler","Longliner"][Math.floor(rng() * 3)]
        : vesselTypes[Math.floor(rng() * vesselTypes.length)],
      flag: flagStates[Math.floor(rng() * flagStates.length)],
      isSpoofed,
      spoofMethod: isSpoofed ? spoofMethods[Math.floor(rng() * spoofMethods.length)] : "None",
      spoofOffset: Math.round(spoofOffset * 10) / 10,
      avgDisc: Math.round(avgDisc * 10) / 10,
      tier: threatTier(avgDisc),
      trajectory,
      startLat,
      startLon,
    });
  }
  return vessels;
}

const VESSELS = generateDataset();

function MiniChart({ trajectory, isSpoofed }) {
  const max = Math.max(...trajectory.map((r) => r.disc), 1);
  const w = 120, h = 36;
  const pts = trajectory
    .map((r, i) => {
      const x = (i / (TIMESTEPS - 1)) * w;
      const y = h - (r.disc / max) * h;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} style={{ display: "block" }}>
      <polyline
        points={pts}
        fill="none"
        stroke={isSpoofed ? "#E24B4A" : "#1D9E75"}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {isSpoofed && (
        <line
          x1="0" y1={h - (THRESHOLD_KM / max) * h}
          x2={w} y2={h - (THRESHOLD_KM / max) * h}
          stroke="#BA7517" strokeWidth="0.8" strokeDasharray="3 2"
        />
      )}
    </svg>
  );
}

function MapView({ vessels, selected, step, onSelect }) {
  const latRange = LAT_MAX - LAT_MIN;
  const lonRange = LON_MAX - LON_MIN;
  const toX = (lon) => ((lon - LON_MIN) / lonRange) * 100;
  const toY = (lat) => ((LAT_MAX - lat) / latRange) * 100;

  return (
    <div style={{ position: "relative", width: "100%", paddingBottom: "60%", background: "#E6F1FB", borderRadius: 12, border: "0.5px solid var(--color-border-tertiary)", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0 }}>
        <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0 }}>
          <rect width="100" height="100" fill="#B5D4F4" opacity="0.3" />
          {[6,8,10,12,14,16,18,20,22,24].map(lat => (
            <line key={lat} x1="0" y1={toY(lat)} x2="100" y2={toY(lat)} stroke="#185FA5" strokeWidth="0.2" opacity="0.2" />
          ))}
          {[110,112,114,116,118,120,122,124,126,128].map(lon => (
            <line key={lon} x1={toX(lon)} y1="0" x2={toX(lon)} y2="100" stroke="#185FA5" strokeWidth="0.2" opacity="0.2" />
          ))}
        </svg>

        {vessels.map((v) => {
          const rec = v.trajectory[Math.min(step, TIMESTEPS - 1)];
          const isSel = selected?.id === v.id;
          const x = toX(rec.satLon);
          const y = toY(rec.satLat);
          const ax = toX(rec.aisLon);
          const ay = toY(rec.aisLat);

          return (
            <svg key={v.id} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"
              style={{ position: "absolute", inset: 0, cursor: "pointer" }}
              onClick={() => onSelect(v)}>
              {v.isSpoofed && isSel && (
                <line x1={x} y1={y} x2={ax} y2={ay} stroke="#E24B4A" strokeWidth="0.4" strokeDasharray="0.8 0.4" />
              )}
              <circle cx={x} cy={y} r={isSel ? 1.4 : 0.9}
                fill={v.isSpoofed ? "#E24B4A" : "#1D9E75"}
                stroke="white" strokeWidth="0.3" opacity={isSel ? 1 : 0.85} />
              {v.isSpoofed && (
                <circle cx={ax} cy={ay} r={isSel ? 1.1 : 0.7}
                  fill="#BA7517" stroke="white" strokeWidth="0.25" opacity={isSel ? 1 : 0.7} />
              )}
            </svg>
          );
        })}

        <div style={{ position: "absolute", bottom: 8, left: 10, display: "flex", gap: 12, fontSize: 10, color: "#185FA5" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#1D9E75", display: "inline-block" }} />
            Satellite (true)
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#BA7517", display: "inline-block" }} />
            AIS (claimed)
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#E24B4A", display: "inline-block" }} />
            Phishing vessel
          </span>
        </div>
        <div style={{ position: "absolute", top: 8, right: 10, fontSize: 10, color: "#185FA5", fontWeight: 500 }}>
          Hour {step + 1} / {TIMESTEPS}
        </div>
      </div>
    </div>
  );
}

export default function PoseidonApp() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState("disc");
  const intervalRef = useRef(null);

  useEffect(() => {
    if (playing) {
      intervalRef.current = setInterval(() => {
        setStep((s) => {
          if (s >= TIMESTEPS - 1) { setPlaying(false); return s; }
          return s + 1;
        });
      }, 300);
    }
    return () => clearInterval(intervalRef.current);
  }, [playing]);

  const displayVessels = VESSELS
    .filter((v) => filter === "all" ? true : filter === "spoofed" ? v.isSpoofed : !v.isSpoofed)
    .sort((a, b) => sortBy === "disc" ? b.avgDisc - a.avgDisc : a.id.localeCompare(b.id));

  const spoofedCount = VESSELS.filter((v) => v.isSpoofed).length;
  const legitCount = VESSELS.filter((v) => !v.isSpoofed).length;
  const avgSpoofDisc = Math.round(VESSELS.filter(v => v.isSpoofed).reduce((s, v) => s + v.avgDisc, 0) / spoofedCount * 10) / 10;
  const avgLegitDisc = Math.round(VESSELS.filter(v => !v.isSpoofed).reduce((s, v) => s + v.avgDisc, 0) / legitCount * 10) / 10;
  const critCount = VESSELS.filter(v => v.tier.label === "CRITICAL" || v.tier.label === "HIGH").length;

  const selRec = selected ? selected.trajectory[Math.min(step, TIMESTEPS - 1)] : null;

  return (
    <div style={{ fontFamily: "var(--font-sans)", color: "var(--color-text-primary)", padding: "1rem 0" }}>
      <div style={{ marginBottom: "1rem" }}>
        <div style={{ fontSize: 18, fontWeight: 500, marginBottom: 2 }}>Project Poseidon — Live simulation</div>
        <div style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
          South China Sea · 120 vessels · 24-hour trajectory playback
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 10, marginBottom: "1rem" }}>
        {[
          { label: "Total vessels", value: 120, color: null },
          { label: "Phishing vessels", value: spoofedCount, color: "#E24B4A" },
          { label: "Avg spoof offset", value: avgSpoofDisc + " km", color: "#D85A30" },
          { label: "High / critical", value: critCount, color: "#A32D2D" },
        ].map((m) => (
          <div key={m.label} style={{ background: "var(--color-background-secondary)", borderRadius: 8, padding: "10px 12px" }}>
            <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 4 }}>{m.label}</div>
            <div style={{ fontSize: 20, fontWeight: 500, color: m.color || "var(--color-text-primary)" }}>{m.value}</div>
          </div>
        ))}
      </div>

      <MapView vessels={VESSELS} selected={selected} step={step} onSelect={setSelected} />

      <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "12px 0" }}>
        <button
          onClick={() => { setStep(0); setPlaying(false); }}
          style={{ padding: "6px 14px", fontSize: 13, borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", cursor: "pointer", color: "var(--color-text-primary)" }}>
          Reset
        </button>
        <button
          onClick={() => setPlaying((p) => !p)}
          style={{ padding: "6px 14px", fontSize: 13, borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: playing ? "var(--color-background-secondary)" : "transparent", cursor: "pointer", color: "var(--color-text-primary)" }}>
          {playing ? "Pause" : "Play"}
        </button>
        <input type="range" min={0} max={TIMESTEPS - 1} value={step} step={1}
          onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }}
          style={{ flex: 1 }} />
        <span style={{ fontSize: 13, color: "var(--color-text-secondary)", minWidth: 60 }}>Hour {step + 1}/{TIMESTEPS}</span>
      </div>

      {selected && selRec && (
        <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, padding: "14px 16px", marginBottom: "1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
            <div>
              <div style={{ fontWeight: 500, fontSize: 15 }}>{selected.name}</div>
              <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginTop: 2 }}>
                {selected.id} · MMSI {selected.mmsi} · {selected.flag} · {selected.type}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ fontSize: 11, padding: "3px 10px", borderRadius: 20, background: selected.tier.bg, color: selected.tier.color, fontWeight: 500 }}>
                {selected.tier.label}
              </span>
              <button onClick={() => setSelected(null)} style={{ fontSize: 13, border: "none", background: "none", cursor: "pointer", color: "var(--color-text-secondary)" }}>✕</button>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10, marginBottom: 10 }}>
            <div style={{ background: "var(--color-background-secondary)", borderRadius: 8, padding: "8px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>AIS (claimed position)</div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>{selRec.aisLat.toFixed(4)}°N, {selRec.aisLon.toFixed(4)}°E</div>
            </div>
            <div style={{ background: "var(--color-background-secondary)", borderRadius: 8, padding: "8px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>Satellite (true position)</div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>{selRec.satLat.toFixed(4)}°N, {selRec.satLon.toFixed(4)}°E</div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10, marginBottom: 10 }}>
            <div style={{ background: "var(--color-background-secondary)", borderRadius: 8, padding: "8px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>Discrepancy now</div>
              <div style={{ fontSize: 16, fontWeight: 500, color: selRec.disc > THRESHOLD_KM ? "#E24B4A" : "#1D9E75" }}>{selRec.disc.toFixed(1)} km</div>
            </div>
            <div style={{ background: "var(--color-background-secondary)", borderRadius: 8, padding: "8px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>Avg over 24h</div>
              <div style={{ fontSize: 16, fontWeight: 500 }}>{selected.avgDisc} km</div>
            </div>
            <div style={{ background: "var(--color-background-secondary)", borderRadius: 8, padding: "8px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>Spoof method</div>
              <div style={{ fontSize: 12, fontWeight: 500, color: selected.isSpoofed ? "#D85A30" : "#1D9E75" }}>{selected.spoofMethod}</div>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 6 }}>Discrepancy over 24 hours (km)</div>
            <MiniChart trajectory={selected.trajectory} isSpoofed={selected.isSpoofed} />
            {selected.isSpoofed && <div style={{ fontSize: 11, color: "#BA7517", marginTop: 4 }}>Dashed line = 10 km detection threshold</div>}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, marginBottom: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 6 }}>
          {["all", "spoofed", "legit"].map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              style={{ padding: "5px 12px", fontSize: 12, borderRadius: 20, cursor: "pointer",
                border: "0.5px solid var(--color-border-secondary)",
                background: filter === f ? "var(--color-background-secondary)" : "transparent",
                color: "var(--color-text-primary)", fontWeight: filter === f ? 500 : 400 }}>
              {f === "all" ? "All vessels" : f === "spoofed" ? "Phishing only" : "Legitimate only"}
            </button>
          ))}
        </div>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Sort by</span>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}
            style={{ fontSize: 12, borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", padding: "4px 8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }}>
            <option value="disc">Avg discrepancy</option>
            <option value="id">Vessel ID</option>
          </select>
        </div>
      </div>

      <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: "90px 1fr 70px 80px 90px 120px", gap: 0, padding: "8px 14px", background: "var(--color-background-secondary)", fontSize: 11, color: "var(--color-text-secondary)", fontWeight: 500 }}>
          <span>Vessel ID</span><span>Name</span><span>Flag</span><span>Avg Δ km</span><span>Tier</span><span>Trajectory</span>
        </div>
        <div style={{ maxHeight: 360, overflowY: "auto" }}>
          {displayVessels.map((v, idx) => (
            <div key={v.id} onClick={() => setSelected(v)}
              style={{ display: "grid", gridTemplateColumns: "90px 1fr 70px 80px 90px 120px", gap: 0, padding: "8px 14px", cursor: "pointer",
                background: selected?.id === v.id ? "var(--color-background-secondary)" : idx % 2 === 0 ? "var(--color-background-primary)" : "var(--color-background-secondary)",
                borderTop: "0.5px solid var(--color-border-tertiary)", alignItems: "center", fontSize: 13 }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--color-text-secondary)" }}>{v.id}</span>
              <span style={{ fontSize: 12, fontWeight: v.isSpoofed ? 500 : 400, color: v.isSpoofed ? "#A32D2D" : "var(--color-text-primary)" }}>{v.name}</span>
              <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{v.flag}</span>
              <span style={{ fontSize: 13, fontWeight: 500, color: v.avgDisc > THRESHOLD_KM ? "#E24B4A" : "#1D9E75" }}>{v.avgDisc}</span>
              <span>
                <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, background: v.tier.bg, color: v.tier.color, fontWeight: 500 }}>{v.tier.label}</span>
              </span>
              <span><MiniChart trajectory={v.trajectory} isSpoofed={v.isSpoofed} /></span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ marginTop: "1rem", padding: "10px 14px", background: "var(--color-background-secondary)", borderRadius: 10, fontSize: 12, color: "var(--color-text-secondary)", display: "flex", gap: 20, flexWrap: "wrap" }}>
        <span>Avg discrepancy — legit: <strong style={{ color: "#1D9E75" }}>{avgLegitDisc} km</strong></span>
        <span>Avg discrepancy — spoofed: <strong style={{ color: "#E24B4A" }}>{avgSpoofDisc} km</strong></span>
        <span>Detection threshold: <strong style={{ color: "#BA7517" }}>{THRESHOLD_KM} km</strong></span>
        <span>Separation ratio: <strong style={{ color: "var(--color-text-primary)" }}>{Math.round(avgSpoofDisc / avgLegitDisc)}×</strong></span>
      </div>
    </div>
  );
}
