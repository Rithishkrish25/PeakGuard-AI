"use client";
/**
 * Factory digital twin — realistic industrial shed built from PBR-ish
 * primitives: metal-clad walls, roof trusses + skylights, concrete floor with
 * safety markings, loom rows, compressor room, chillers, motor/pump skids,
 * transformer yard, cable trays. Heat overlays + animated load-flow are
 * driven by live /api/command-centre machine_groups. No cartoon/toy styling:
 * muted graphite / steel blue-grey, painted machinery teal & amber accents.
 */
import { useMemo, useRef } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { MachineGroup } from "@/lib/api";
import { fmtKva, fmtPct } from "@/lib/format";
import { ZONES, groupById, heatColor, heatOpacity, type ZoneDef } from "./zones";

type V3 = [number, number, number];

function Box({ pos, size, color, metal = 0.35, rough = 0.6, opacity, emissive }: {
  pos: V3; size: V3; color: string; metal?: number; rough?: number; opacity?: number; emissive?: string;
}) {
  return (
    <mesh position={pos} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} metalness={metal} roughness={rough}
        transparent={opacity !== undefined} opacity={opacity ?? 1}
        emissive={emissive ?? "#000000"} emissiveIntensity={emissive ? 0.55 : 0} />
    </mesh>
  );
}
function Cyl({ pos, r, h, color, rot, metal = 0.55, rough = 0.42, emissive }: {
  pos: V3; r: number; h: number; color: string; rot?: V3; metal?: number; rough?: number; emissive?: string;
}) {
  return (
    <mesh position={pos} rotation={rot} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, h, 20]} />
      <meshStandardMaterial color={color} metalness={metal} roughness={rough}
        emissive={emissive ?? "#000000"} emissiveIntensity={emissive ? 0.9 : 0} />
    </mesh>
  );
}

/* ------------------------------- Machines ------------------------------- */

function Loom({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Box pos={[0, 0.55, 0]} size={[3.4, 1.1, 1.7]} color="#2f6f6a" metal={0.45} rough={0.5} />
      <Box pos={[-1.45, 1.05, 0]} size={[0.35, 1.5, 1.7]} color="#274b57" />
      <Box pos={[1.45, 1.05, 0]} size={[0.35, 1.5, 1.7]} color="#274b57" />
      <Cyl pos={[-0.9, 1.45, 0]} r={0.42} h={1.5} color="#c9cfd6" rot={[Math.PI / 2, 0, 0]} rough={0.85} metal={0.05} />
      <Cyl pos={[0.95, 1.25, 0]} r={0.3} h={1.5} color="#8a94a3" rot={[Math.PI / 2, 0, 0]} />
      <Box pos={[0, 1.32, 0]} size={[1.7, 0.06, 1.45]} color="#d8dde3" rough={0.9} metal={0.02} />
      <Cyl pos={[1.15, 0.45, 0.95]} r={0.34} h={0.8} color="#3c4b5c" rot={[0, 0, Math.PI / 2]} />
    </group>
  );
}
function Compressor({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Box pos={[0, 0.25, 0]} size={[3.6, 0.5, 2]} color="#4a5568" rough={0.8} />
      <Cyl pos={[-0.7, 1.35, 0]} r={0.85} h={2.4} color="#b07a2a" rot={[0, 0, Math.PI / 2]} rough={0.45} />
      <Box pos={[1.25, 1.25, 0]} size={[1.1, 1.5, 1.5]} color="#5d6d80" />
      <Cyl pos={[1.25, 2.25, 0]} r={0.16} h={0.9} color="#7d8a99" />
      <Cyl pos={[-0.7, 2.45, 0]} r={0.13} h={0.7} color="#7d8a99" />
    </group>
  );
}
function Chiller({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Box pos={[0, 1.05, 0]} size={[3.2, 2.1, 2.4]} color="#4a6d8c" rough={0.5} />
      <Box pos={[0, 2.16, 0]} size={[3.3, 0.14, 2.5]} color="#3a5872" />
      {[-0.8, 0.8].map((dx) => (
        <group key={dx} position={[dx, 2.28, 0]}>
          <Cyl pos={[0, 0, 0]} r={0.62} h={0.18} color="#22303f" />
          <Cyl pos={[0, 0.12, 0]} r={0.16} h={0.16} color="#8a94a3" />
        </group>
      ))}
      <Box pos={[0, 1.1, 1.23]} size={[2.7, 1.5, 0.06]} color="#2c4257" rough={0.7} />
    </group>
  );
}
function MotorSkid({ x, z, accent }: { x: number; z: number; accent: string }) {
  return (
    <group position={[x, 0, z]}>
      <Box pos={[0, 0.22, 0]} size={[3.4, 0.44, 1.7]} color="#46536a" rough={0.75} />
      <Cyl pos={[-0.75, 1.0, 0]} r={0.62} h={1.7} color={accent} rot={[0, 0, Math.PI / 2]} rough={0.45} />
      {[-1.25, -0.75, -0.25].map((dx) => <Cyl key={dx} pos={[dx, 1.0, 0]} r={0.68} h={0.12} color="#334155" rot={[0, 0, Math.PI / 2]} />)}
      <Box pos={[0.95, 0.85, 0]} size={[1.1, 0.85, 1.1]} color="#5d6d80" />
      <Cyl pos={[0.95, 1.55, 0]} r={0.14} h={0.6} color="#7d8a99" />
    </group>
  );
}
function PumpSkid({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Box pos={[0, 0.22, 0]} size={[3.4, 0.44, 1.7]} color="#46536a" rough={0.75} />
      <Cyl pos={[-1, 0.95, 0]} r={0.55} h={1.3} color="#3d7a5c" rot={[0, 0, Math.PI / 2]} rough={0.45} />
      <Cyl pos={[0.55, 0.9, 0]} r={0.62} h={0.55} color="#4a6d8c" rot={[Math.PI / 2, 0, 0]} />
      <Cyl pos={[0.55, 1.85, 0]} r={0.17} h={0.95} color="#7d8a99" />
      <Cyl pos={[1.45, 0.9, 0]} r={0.17} h={1.1} color="#7d8a99" rot={[0, 0, Math.PI / 2]} />
    </group>
  );
}
function AuxUnit({ x, z, i }: { x: number; z: number; i: number }) {
  return i % 2 === 0 ? (
    <group position={[x, 0, z]}>
      <Box pos={[0, 1.15, 0]} size={[1.7, 2.3, 0.9]} color="#54637a" rough={0.55} />
      <Box pos={[0, 1.55, 0.47]} size={[1.35, 0.8, 0.04]} color="#1d2a3d" rough={0.35} emissive="#14532d" />
      <Box pos={[0, 0.75, 0.47]} size={[1.35, 0.1, 0.04]} color="#2dd4bf" emissive="#2dd4bf" />
    </group>
  ) : (
    <group position={[x, 0, z]}>
      <Box pos={[0, 0.6, 0]} size={[3, 1.2, 1.6]} color="#5b5470" rough={0.6} />
      <Cyl pos={[0, 1.55, 0]} r={0.5} h={2.2} color="#8a94a3" rot={[0, 0, Math.PI / 2]} />
    </group>
  );
}

function ZoneMachines({ zone }: { zone: ZoneDef }) {
  const items: React.ReactNode[] = [];
  if (zone.id === "looms") {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++)
      items.push(<Loom key={`${r}-${c}`} x={zone.x - 10 + c * 5} z={zone.z - 7.5 + r * 5} />);
  } else if (zone.id === "compressors") {
    for (let i = 0; i < 4; i++) items.push(<Compressor key={i} x={zone.x - 4.5 + (i % 2) * 8} z={zone.z - 2.6 + Math.floor(i / 2) * 5.2} />);
  } else if (zone.id === "chillers") {
    for (let i = 0; i < 3; i++) items.push(<Chiller key={i} x={zone.x} z={zone.z - 4.2 + i * 4.2} />);
  } else if (zone.id === "motors") {
    for (let i = 0; i < 3; i++) items.push(<MotorSkid key={i} x={zone.x - 5 + i * 5} z={zone.z} accent="#5b6b7d" />);
  } else if (zone.id === "pumps") {
    for (let i = 0; i < 3; i++) items.push(<PumpSkid key={i} x={zone.x - 4.6 + i * 4.6} z={zone.z} />);
  } else {
    for (let i = 0; i < 6; i++) items.push(<AuxUnit key={i} x={zone.x - 7.5 + (i % 3) * 6.5} z={zone.z - 2.6 + Math.floor(i / 3) * 5.2} i={i} />);
  }
  return <>{items}</>;
}

/* ------------------------------ Building -------------------------------- */

function Building() {
  const columns: V3[] = [];
  for (let x = -30; x <= 30; x += 10) { columns.push([x, 3.5, -19]); columns.push([x, 3.5, 19]); }
  for (let z = -10; z <= 10; z += 10) { columns.push([-31, 3.5, z]); columns.push([31, 3.5, z]); }
  return (
    <group>
      {/* ground + concrete floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[4, -0.06, 0]} receiveShadow>
        <planeGeometry args={[110, 70]} />
        <meshStandardMaterial color="#232d3d" roughness={0.95} metalness={0.02} />
      </mesh>
      <Box pos={[0, 0.02, 0]} size={[64, 0.12, 40]} color="#39465c" rough={0.88} metal={0.05} />
      {/* expansion joints + safety lines */}
      {[-20, -10, 0, 10, 20].map((x) => <Box key={`j${x}`} pos={[x, 0.09, 0]} size={[0.08, 0.02, 39]} color="#2b3649" rough={0.9} />)}
      <Box pos={[0, 0.09, 9.6]} size={[62, 0.02, 0.28]} color="#c9a227" rough={0.8} />
      <Box pos={[3.5, 0.09, 0]} size={[0.28, 0.02, 38]} color="#c9a227" rough={0.8} />
      <Box pos={[-15, 0.09, 8.6]} size={[27, 0.02, 0.22]} color="#c9a227" rough={0.8} />
      {/* walls: metal cladding, cutaway height so the floor stays visible */}
      <Box pos={[0, 3, -19.8]} size={[64, 6, 0.4]} color="#54657d" rough={0.62} metal={0.5} />
      <Box pos={[-31.8, 3, 0]} size={[0.4, 6, 40]} color="#4d5f77" rough={0.62} metal={0.5} />
      <Box pos={[31.8, 3, 0]} size={[0.4, 6, 40]} color="#4d5f77" rough={0.62} metal={0.5} />
      <Box pos={[0, 1.1, 19.8]} size={[64, 2.2, 0.4]} color="#54657d" rough={0.62} metal={0.5} />
      {/* cladding ribs on back wall */}
      {Array.from({ length: 16 }, (_, i) => -30 + i * 4).map((x) => (
        <Box key={x} pos={[x, 3, -19.55]} size={[0.18, 6, 0.12]} color="#61738f" rough={0.55} metal={0.55} />
      ))}
      {/* columns + roof trusses + skylight strips */}
      {columns.map((p, i) => <Box key={i} pos={p} size={[0.55, 7, 0.55]} color="#5d6d80" rough={0.5} metal={0.6} />)}
      {[-25, -15, -5, 5, 15, 25].map((x) => (
        <group key={x}>
          <Box pos={[x, 7.4, 0]} size={[0.4, 0.5, 39]} color="#66788f" rough={0.5} metal={0.6} />
          <Box pos={[x, 8.1, 0]} size={[0.3, 0.35, 39]} color="#576a82" rough={0.5} metal={0.6} />
        </group>
      ))}
      {[-20, 0, 20].map((x) => (
        <mesh key={`sky${x}`} position={[x, 8.45, 0]} rotation={[0, 0, 0]}>
          <boxGeometry args={[7, 0.1, 36]} />
          <meshStandardMaterial color="#9fc4d8" transparent opacity={0.28} roughness={0.25} metalness={0.1} />
        </mesh>
      ))}
      {/* industrial high-bay lights */}
      {[-20, -5, 10, 25].map((x) => [-10, 4].map((z) => (
        <group key={`${x}-${z}`} position={[x, 6.9, z]}>
          <Cyl pos={[0, 0.35, 0]} r={0.05} h={0.7} color="#334155" />
          <Cyl pos={[0, 0, 0]} r={0.55} h={0.35} color="#2b3649" />
          <Cyl pos={[0, -0.2, 0]} r={0.42} h={0.08} color="#f5e6c4" emissive="#f5e6c4" />
        </group>
      )))}
      {/* cable trays along the spine */}
      <Box pos={[3.5, 5.6, 0]} size={[0.9, 0.14, 38]} color="#6b7c93" rough={0.45} metal={0.65} />
      <Box pos={[0, 5.6, 9.6]} size={[62, 0.14, 0.9]} color="#6b7c93" rough={0.45} metal={0.65} />
    </group>
  );
}

function TransformerYard() {
  return (
    <group position={[40, 0, -2]}>
      <Box pos={[0, 0.05, 0]} size={[11, 0.15, 13]} color="#333f54" rough={0.9} />
      {[-3.2, 3.2].map((dz) => (
        <group key={dz} position={[0, 0, dz]}>
          <Box pos={[0, 1.7, 0]} size={[3.6, 3.4, 2.6]} color="#3f5a52" rough={0.5} metal={0.5} />
          {[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].map((dx) => (
            <Box key={dx} pos={[dx, 1.7, 1.45]} size={[0.28, 2.9, 0.3]} color="#34504a" rough={0.55} metal={0.5} />
          ))}
          {[-1.1, 0, 1.1].map((dx) => (
            <group key={dx} position={[dx, 3.4, 0]}>
              <Cyl pos={[0, 0.55, 0]} r={0.17} h={1.1} color="#7a4a3a" rough={0.6} />
              <Cyl pos={[0, 1.15, 0]} r={0.09} h={0.25} color="#aab4c2" />
            </group>
          ))}
          <Cyl pos={[1.9, 2.6, 0]} r={0.55} h={1.9} color="#48665e" rot={[0, 0, Math.PI / 2]} />
        </group>
      ))}
      {/* fence posts */}
      {[-5, -2.5, 0, 2.5, 5].map((x) => <Box key={`f${x}`} pos={[x, 1, 6.2]} size={[0.12, 2, 0.12]} color="#7d8a99" />)}
      <Box pos={[0, 1.9, 6.2]} size={[10.5, 0.08, 0.08]} color="#7d8a99" />
      <Html position={[0, 5.6, 0]} center distanceFactor={55} occlude={false}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#e8eef7", background: "rgba(13,20,32,0.82)", border: "1px solid rgba(245,158,11,0.55)", borderRadius: 6, padding: "2px 7px", whiteSpace: "nowrap", pointerEvents: "none" }}>
          Transformer yard
        </div>
      </Html>
    </group>
  );
}

function ElectricalRoom() {
  return (
    <group position={[26.5, 0, 2.5]}>
      <Box pos={[0, 2, 0]} size={[9, 4, 7]} color="#43536b" rough={0.6} metal={0.45} />
      <Box pos={[0, 4.15, 0]} size={[9.4, 0.3, 7.4]} color="#35455c" rough={0.55} metal={0.5} />
      {[-3, -1, 1, 3].map((dx) => <Box key={dx} pos={[dx, 1.7, 3.53]} size={[1.5, 2.6, 0.08]} color="#2c3a50" rough={0.5} />)}
      <Html position={[0, 5.2, 0]} center distanceFactor={55} occlude={false}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#e8eef7", background: "rgba(13,20,32,0.82)", border: "1px solid rgba(100,116,139,0.6)", borderRadius: 6, padding: "2px 7px", whiteSpace: "nowrap", pointerEvents: "none" }}>
          Electrical room · MCC
        </div>
      </Html>
    </group>
  );
}

/* ------------------------- Heat + load flow ------------------------------ */

const FEED: V3 = [35.5, 4.6, -2];

function FlowLine({ to, intensity }: { to: V3; intensity: number }) {
  const [tx, ty, tz] = to;
  const curve = useMemo(() => new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(...FEED),
    new THREE.Vector3((FEED[0] + tx) / 2, 6.2, (FEED[2] + tz) / 2),
    new THREE.Vector3(tx, ty, tz),
  ), [tx, ty, tz]);
  const points = useMemo(() => curve.getPoints(40), [curve]);
  const dots = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    dots.current.forEach((m, i) => {
      if (!m) return;
      const u = (t * (0.12 + intensity * 0.004) + i / 3) % 1;
      m.position.copy(curve.getPoint(u));
    });
  });
  return (
    <group>
      <Line points={points} color="#f59e0b" lineWidth={1.4} dashed dashSize={0.7} gapSize={0.45} transparent opacity={0.55} />
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => { dots.current[i] = m; }}>
          <sphereGeometry args={[0.17, 12, 12]} />
          <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.6} />
        </mesh>
      ))}
    </group>
  );
}

function Zone({ zone, group, selected, onSelect }: {
  zone: ZoneDef; group?: MachineGroup; selected: boolean; onSelect: (id: string) => void;
}) {
  const pct = group?.peak_contribution_pct ?? 0;
  const handle = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onSelect(zone.id); };
  return (
    <group>
      <ZoneMachines zone={zone} />
      {/* heat overlay */}
      <mesh position={[zone.x, 2.9, zone.z]} onClick={handle}>
        <boxGeometry args={[zone.w, 0.18, zone.d]} />
        <meshStandardMaterial color={heatColor(pct)} transparent opacity={heatOpacity(pct)}
          emissive={heatColor(pct)} emissiveIntensity={0.7} depthWrite={false} />
      </mesh>
      {/* invisible click volume */}
      <mesh position={[zone.x, 1.6, zone.z]} onClick={handle}>
        <boxGeometry args={[zone.w, 3.2, zone.d]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {selected ? (
        <lineSegments position={[zone.x, 1.7, zone.z]}>
          <edgesGeometry args={[new THREE.BoxGeometry(zone.w + 0.4, 3.4, zone.d + 0.4)]} />
          <lineBasicMaterial color="#2dd4bf" />
        </lineSegments>
      ) : null}
      <Html position={[zone.x, 4.6, zone.z]} center distanceFactor={58} occlude={false}>
        <button onClick={() => onSelect(zone.id)} aria-label={`Select ${zone.label}`}
          style={{
            fontSize: 11, fontWeight: 700, color: "#e8eef7", cursor: "pointer",
            background: selected ? "rgba(13,60,54,0.92)" : "rgba(13,20,32,0.82)",
            border: `1px solid ${selected ? "#2dd4bf" : heatColor(pct)}`,
            borderRadius: 6, padding: "2px 7px", whiteSpace: "nowrap",
          }}>
          {zone.label}{group ? ` · ${fmtKva(group.load_kva)} · ${fmtPct(pct)}` : ""}
        </button>
      </Html>
      <FlowLine to={[zone.x, 3.4, zone.z]} intensity={pct} />
    </group>
  );
}

export default function TwinScene({ groups, selected, onSelect }: {
  groups: MachineGroup[]; selected: string | null; onSelect: (id: string) => void;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [38, 34, 47], fov: 40, near: 0.5, far: 260 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      style={{ background: "#0d1420" }}
    >
      <fog attach="fog" args={["#0d1420", 120, 230]} />
      <hemisphereLight args={["#c7d8ec", "#33415a", 1.25]} />
      <directionalLight position={[45, 60, 25]} intensity={2.5} color="#fff2dd" castShadow
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-55} shadow-camera-right={55}
        shadow-camera-top={45} shadow-camera-bottom={-45} shadow-bias={-0.0004} />
      <directionalLight position={[-40, 30, -30]} intensity={0.5} color="#9db8d9" />
      <pointLight position={[-15, 7, -3]} intensity={180} distance={55} color="#ffe9c4" />
      <pointLight position={[16, 7, 6]} intensity={140} distance={50} color="#ffe9c4" />

      <Building />
      <TransformerYard />
      <ElectricalRoom />
      {ZONES.map((z) => (
        <Zone key={z.id} zone={z} group={groupById(groups, z.id)} selected={selected === z.id} onSelect={onSelect} />
      ))}

      <OrbitControls makeDefault enableDamping dampingFactor={0.08}
        minDistance={22} maxDistance={130} maxPolarAngle={Math.PI / 2.15}
        target={[2, 1, 0]} />
    </Canvas>
  );
}
