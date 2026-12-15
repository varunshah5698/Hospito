"use client";

import { useEffect, useMemo, useRef, type ComponentRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line, RoundedBox, Billboard } from "@react-three/drei";
import * as THREE from "three";

/**
 * A stylised Mumbai for the landing page. Not a map, not a game: a miniature
 * city diorama with one ambulance running the story route down the avenue.
 * All geometry is procedural — no external assets — so it loads instantly and
 * matches the lavender/plum palette.
 *
 * `progress` (0..1) is driven by scroll and moves the camera through the
 * six story beats. The scene is mounted once and reused.
 */

type SceneProps = { progress: number; reducedMotion: boolean };

const ORANGE = "#e24b2f";
const READY = "#1f8a5b";
const MUTED = "#8f7d92";
const ASPHALT = "#4b3752";
const LAVENDER_FOG = "#e6d6f8";

/** Deterministic pseudo-random so the city looks the same every load. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/* ------------------------------------------------------------------ */
/* Shared geometry + facade textures                                   */
/* ------------------------------------------------------------------ */

const BOX = new THREE.BoxGeometry(1, 1, 1);

function facadeTexture(base: string, lit: string, cols: number, rows: number, seed: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext("2d")!;
  const rand = rng(seed);

  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);

  // Subtle vertical shade so towers don't read flat.
  const shade = g.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, "rgba(255,255,255,0.20)");
  shade.addColorStop(0.55, "rgba(255,255,255,0)");
  shade.addColorStop(1, "rgba(53,1,43,0.10)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 256, 256);

  const cw = 256 / cols;
  const ch = 256 / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const isLit = rand() > 0.86;
      g.fillStyle = isLit ? lit : "#69506f";
      g.globalAlpha = isLit ? 0.92 : 0.72;
      g.fillRect(x * cw + cw * 0.24, y * ch + ch * 0.28, cw * 0.52, ch * 0.36);
    }
  }
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function useCityMaterials() {
  return useMemo(() => {
    const roof = new THREE.MeshStandardMaterial({ color: "#e9def7", roughness: 0.95 });
    const tower = (base: string, lit: string, cols: number, rows: number, seed: number) => {
      const map = facadeTexture(base, lit, cols, rows, seed);
      const facade = new THREE.MeshStandardMaterial({ map, roughness: 0.88, metalness: 0 });
      // BoxGeometry face order: +x, -x, +y, -y, +z, -z
      return [facade, facade, roof, roof, facade, facade];
    };
    const windows = (base: string, cols: number, rows: number, seed: number) => {
      const map = facadeTexture(base, "#ffe2b0", cols, rows, seed);
      const facade = new THREE.MeshStandardMaterial({ map, roughness: 0.7, metalness: 0 });
      return [facade, facade, roof, roof, facade, facade];
    };
    return {
      lavender: tower("#e2d2f8", "#ffd59c", 6, 11, 11),
      plum: tower("#c9aeee", "#ffd59c", 5, 9, 23),
      cream: tower("#f5ebfc", "#ffcf8f", 6, 8, 37),
      pale: tower("#eadffb", "#ffd59c", 5, 7, 51),
      hospital: windows("#fff8ef", 4, 5, 71),
      hospitalMuted: windows("#e8e0ee", 4, 5, 83),
    };
  }, []);
}

/* ------------------------------------------------------------------ */
/* Floating map chips                                                  */
/* ------------------------------------------------------------------ */

function chipTexture(text: string, accent: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 144;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "rgba(48, 5, 40, 0.93)";
  g.beginPath();
  g.roundRect(6, 6, 628, 132, 40);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.16)";
  g.lineWidth = 2.5;
  g.stroke();
  g.fillStyle = accent;
  g.shadowColor = accent;
  g.shadowBlur = 22;
  g.beginPath();
  g.arc(54, 72, 11, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = "#ffffff";
  g.font = "600 33px system-ui, -apple-system, 'Segoe UI', sans-serif";
  g.textBaseline = "middle";
  g.fillText(text, 84, 74);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function Chip({
  text,
  accent,
  position,
  width,
  visible = true,
}: {
  text: string;
  accent: string;
  position: [number, number, number];
  width: number;
  visible?: boolean;
}) {
  const tex = useMemo(() => chipTexture(text, accent), [text, accent]);
  const mat = useRef<THREE.MeshBasicMaterial>(null);

  useFrame((_, delta) => {
    if (!mat.current) return;
    mat.current.opacity = THREE.MathUtils.damp(mat.current.opacity, visible ? 1 : 0, 8, Math.min(delta, 0.05));
  });

  return (
    <Billboard position={position}>
      <mesh>
        <planeGeometry args={[width, width * 0.225]} />
        <meshBasicMaterial
          ref={mat}
          map={tex}
          transparent
          opacity={0}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
    </Billboard>
  );
}

/* ------------------------------------------------------------------ */
/* City                                                                */
/* ------------------------------------------------------------------ */

type Building = { x: number; z: number; w: number; d: number; h: number; tone: number; tank: boolean; setback: boolean; near: boolean };

const HOSPITALS: Array<{ position: [number, number, number]; ready: boolean }> = [
  { position: [-3, 0, -8], ready: false },
  { position: [14, 0, -7], ready: true },
];

const AVENUE_HALF = 3.5;
const CROSS_STREETS = [-22, 20];

function Buildings({ materials }: { materials: ReturnType<typeof useCityMaterials> }) {
  const buildings = useMemo(() => {
    const rand = rng(151);
    const out: Building[] = [];
    const tones = ["lavender", "plum", "cream", "pale"] as const;

    for (let i = 0; i < 240 && out.length < 96; i++) {
      const x = (rand() - 0.5) * 68;
      const north = rand() > 0.2;
      const z = north ? -AVENUE_HALF - 5 - rand() * 24 : 21 + rand() * 13;
      // South side is the camera-side park except at the far edges.
      if (!north && Math.abs(x) < 26) continue;
      if (CROSS_STREETS.some((cx) => Math.abs(x - cx) < 3.6)) continue;
      if (Math.hypot(x - 14, z + 7) < 7.5) continue;
      if (Math.hypot(x + 3, z + 8) < 6.5) continue;

      const w = 1.7 + rand() * 3.0;
      const d = 1.7 + rand() * 3.0;
      const h = rand() > 0.88 ? 7.5 + rand() * 5.5 : 1.8 + rand() * 4.8;
      if (
        out.some(
          (b) => Math.abs(b.x - x) < (b.w + w) / 2 + 0.9 && Math.abs(b.z - z) < (b.d + d) / 2 + 0.9,
        )
      ) {
        continue;
      }

      out.push({
        x,
        z,
        w,
        d,
        h,
        tone: Math.floor(rand() * tones.length),
        tank: rand() > 0.68,
        setback: h > 4.5 && rand() > 0.5,
        near: north && z > -12,
      });
    }
    return out.map((b) => ({ ...b, key: `${b.x.toFixed(2)}-${b.z.toFixed(2)}`, toneName: tones[b.tone] }));
  }, []);

  const ledgeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f7f1fd", roughness: 0.9 }), []);
  const beaconMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, toneMapped: false }),
    [],
  );
  const beaconPositions = useMemo(
    () =>
      buildings
        .filter((b) => b.h > 9)
        .slice(0, 6)
        .map((b) => [b.x, b.h + (b.setback ? b.h * 0.24 : 0) + 2.0, b.z] as [number, number, number]),
    [buildings],
  );

  useFrame(({ clock }) => {
    // three.js materials are animated imperatively, outside React's render tree.
    // eslint-disable-next-line react-hooks/immutability
    beaconMat.opacity = Math.sin(clock.elapsedTime * 2.4) > 0.35 ? 0.95 : 0.12;
  });

  return (
    <group>
      {buildings.map((b) => (
        <group key={b.key} position={[b.x, 0, b.z]}>
          <mesh geometry={BOX} material={materials[b.toneName]} scale={[b.w, b.h, b.d]} position={[0, b.h / 2, 0]} castShadow receiveShadow />
          {/* Roof parapet */}
          <mesh geometry={BOX} material={ledgeMat} scale={[b.w + 0.16, 0.16, b.d + 0.16]} position={[0, b.h + 0.08, 0]} castShadow />
          {b.setback && (
            <group>
              <mesh
                geometry={BOX}
                material={materials[b.toneName]}
                scale={[b.w * 0.64, b.h * 0.24, b.d * 0.64]}
                position={[0, b.h + b.h * 0.12, 0]}
                castShadow
                receiveShadow
              />
              <mesh
                geometry={BOX}
                material={ledgeMat}
                scale={[b.w * 0.72, 0.14, b.d * 0.72]}
                position={[0, b.h + b.h * 0.24 + 0.07, 0]}
                castShadow
              />
            </group>
          )}
          {b.tank && (
            <group position={[b.w * 0.2, b.h + (b.setback ? b.h * 0.24 : 0), b.d * 0.1]}>
              <mesh position={[0, 0.34, 0]} castShadow>
                <cylinderGeometry args={[0.32, 0.32, 0.66, 10]} />
                <meshStandardMaterial color="#8d6f9a" roughness={0.85} />
              </mesh>
              <mesh position={[0, 0.74, 0]} castShadow>
                <cylinderGeometry args={[0.34, 0.34, 0.08, 10]} />
                <meshStandardMaterial color="#6f567c" roughness={0.9} />
              </mesh>
            </group>
          )}
          {b.h > 9 && (
            <mesh position={[0, b.h + (b.setback ? b.h * 0.24 : 0) + 0.9, 0]} castShadow>
              <cylinderGeometry args={[0.03, 0.05, 1.8, 5]} />
              <meshStandardMaterial color="#5d4468" roughness={0.8} />
            </mesh>
          )}
          {b.near && (
            <group>
              {/* Warm shopfront glow at street level */}
              <mesh position={[0, 0.5, b.d / 2 + 0.015]}>
                <boxGeometry args={[b.w * 0.82, 0.55, 0.04]} />
                <meshStandardMaterial color="#f9e2c4" emissive="#ffb45e" emissiveIntensity={0.42} roughness={0.5} />
              </mesh>
              {/* Awning */}
              <mesh position={[0, 1.02, b.d / 2 + 0.22]} castShadow>
                <boxGeometry args={[b.w * 0.72, 0.09, 0.46]} />
                <meshStandardMaterial color={b.tone % 2 === 0 ? ORANGE : "#7d4d73"} roughness={0.75} />
              </mesh>
            </group>
          )}
        </group>
      ))}
      {beaconPositions.map((p, i) => (
        <mesh key={i} position={p} material={beaconMat}>
          <sphereGeometry args={[0.1, 8, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function Roads() {
  const dashes = useMemo(() => {
    const out: Array<[number, number]> = [];
    for (let x = -33; x <= 33; x += 3.3) {
      if (CROSS_STREETS.some((cx) => Math.abs(x - cx) < 3.2)) continue;
      out.push([x, 0]);
    }
    return out;
  }, []);
  const dashRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (!dashRef.current) return;
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const one = new THREE.Vector3(1, 1, 1);
    dashes.forEach(([x, z], i) => {
      pos.set(x, 0.026, z);
      m.compose(pos, quat, one);
      dashRef.current!.setMatrixAt(i, m);
    });
    dashRef.current.instanceMatrix.needsUpdate = true;
  }, [dashes]);

  return (
    <group>
      {/* Avenue */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
        <planeGeometry args={[72, AVENUE_HALF * 2]} />
        <meshStandardMaterial color={ASPHALT} roughness={0.95} />
      </mesh>
      {/* Cross streets */}
      {CROSS_STREETS.map((cx) => (
        <mesh key={cx} rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0.008, 0]} receiveShadow>
          <planeGeometry args={[6.4, 70]} />
          <meshStandardMaterial color={ASPHALT} roughness={0.95} />
        </mesh>
      ))}
      {/* Hospital driveway */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[14, 0.012, -5.1]} receiveShadow>
        <planeGeometry args={[4.2, 5.4]} />
        <meshStandardMaterial color={ASPHALT} roughness={0.95} />
      </mesh>
      {/* Sidewalks */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[0, 0.06, s * (AVENUE_HALF + 1.0)]} receiveShadow castShadow>
          <boxGeometry args={[72, 0.12, 1.8]} />
          <meshStandardMaterial color="#e8dcf6" roughness={0.95} />
        </mesh>
      ))}
      {/* Lane dashes */}
      <instancedMesh ref={dashRef} args={[undefined, undefined, dashes.length]} receiveShadow>
        <planeGeometry args={[1.5, 0.16]} />
        <meshStandardMaterial color="#f6efff" roughness={0.7} />
      </instancedMesh>
      {/* Zebra crossing at the hospital entrance */}
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[14.3, 0.028, -3.15 + i * 0.9]} receiveShadow>
          <planeGeometry args={[2.9, 0.44]} />
          <meshStandardMaterial color="#f4edfb" roughness={0.8} />
        </mesh>
      ))}
      {/* Park lawn on the camera side */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 10.6]} receiveShadow>
        <planeGeometry args={[56, 11]} />
        <meshStandardMaterial color="#e2ebdb" roughness={1} />
      </mesh>
    </group>
  );
}

function Trees() {
  const trees = useMemo(() => {
    const rand = rng(99);
    const out: Array<{ x: number; z: number; s: number }> = [];
    for (let i = 0; i < 30; i++) {
      const x = -30 + rand() * 60;
      const z = 5.8 + rand() * 8.2;
      if (Math.abs(x - 14) < 3.5) continue;
      out.push({ x, z, s: 0.75 + rand() * 0.65 });
    }
    for (let i = 0; i < 14; i++) {
      const x = -32 + rand() * 64;
      const z = -AVENUE_HALF - 1.6 - rand() * 0.9;
      if (Math.abs(x - 14) < 5 || Math.abs(x + 5) < 4.2) continue;
      out.push({ x, z, s: 0.55 + rand() * 0.3 });
    }
    return out;
  }, []);

  return (
    <group>
      {trees.map((t, i) => (
        <group key={i} position={[t.x, 0, t.z]} scale={t.s}>
          <mesh position={[0, 0.4, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.1, 0.8, 6]} />
            <meshStandardMaterial color="#6d4c3f" roughness={0.95} />
          </mesh>
          <mesh position={[0, 1.2, 0]} castShadow>
            <icosahedronGeometry args={[0.72, 0]} />
            <meshStandardMaterial color="#86a37e" roughness={0.9} flatShading />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function StreetLamps() {
  const lamps = useMemo(() => {
    const out: Array<[number, number]> = [];
    for (let x = -30; x <= 30; x += 9) out.push([x, -(AVENUE_HALF + 1.7)]);
    return out;
  }, []);
  return (
    <group>
      {lamps.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.05, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.06, 2.1, 6]} />
            <meshStandardMaterial color="#5b4566" roughness={0.8} />
          </mesh>
          <mesh position={[0, 2.16, 0]}>
            <sphereGeometry args={[0.12, 10, 10]} />
            <meshBasicMaterial color="#ffd9a3" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

const PARKED = [
  { x: -27.5, z: -2.85, color: "#f2e3cd", auto: false },
  { x: -18.5, z: -2.9, color: "#b79bd8", auto: false },
  { x: 2.2, z: -2.9, color: "#a9c4b6", auto: false },
  { x: 6.4, z: -2.85, color: "#f2c230", auto: true },
  { x: 24.5, z: -2.9, color: "#e8c9a6", auto: false },
  { x: 28.6, z: -2.85, color: "#c9b0e8", auto: false },
];

function ParkedTraffic() {
  return (
    <group>
      {PARKED.map((v, i) =>
        v.auto ? (
          <group key={i} position={[v.x, 0, v.z]}>
            <RoundedBox args={[0.98, 0.52, 0.72]} radius={0.14} smoothness={3} position={[0, 0.4, 0]} castShadow>
              <meshStandardMaterial color={v.color} roughness={0.5} />
            </RoundedBox>
            <RoundedBox args={[0.86, 0.16, 0.7]} radius={0.08} smoothness={2} position={[-0.03, 0.74, 0]} castShadow>
              <meshStandardMaterial color="#332b33" roughness={0.6} />
            </RoundedBox>
            <mesh position={[0.33, 0.56, 0]}>
              <boxGeometry args={[0.06, 0.3, 0.6]} />
              <meshStandardMaterial color="#2d2433" roughness={0.2} metalness={0.3} />
            </mesh>
            {[
              [0.35, 0],
              [-0.28, 0.3],
              [-0.28, -0.3],
            ].map(([x, z], w) => (
              <mesh key={w} position={[x, 0.16, z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.16, 0.16, 0.1, 12]} />
                <meshStandardMaterial color="#241c28" roughness={0.95} />
              </mesh>
            ))}
          </group>
        ) : (
          <group key={i} position={[v.x, 0, v.z]}>
            <RoundedBox args={[1.45, 0.4, 0.72]} radius={0.12} smoothness={3} position={[0, 0.3, 0]} castShadow>
              <meshStandardMaterial color={v.color} roughness={0.45} metalness={0.05} />
            </RoundedBox>
            <RoundedBox args={[0.74, 0.3, 0.64]} radius={0.1} smoothness={2} position={[-0.06, 0.58, 0]} castShadow>
              <meshStandardMaterial color="#3a2e42" roughness={0.25} metalness={0.25} />
            </RoundedBox>
            {[
              [0.45, 0.34],
              [0.45, -0.34],
              [-0.45, 0.34],
              [-0.45, -0.34],
            ].map(([x, z], w) => (
              <mesh key={w} position={[x, 0.16, z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.16, 0.16, 0.1, 12]} />
                <meshStandardMaterial color="#241c28" roughness={0.95} />
              </mesh>
            ))}
            <mesh position={[0.73, 0.32, 0.22]}>
              <boxGeometry args={[0.03, 0.1, 0.14]} />
              <meshBasicMaterial color="#fff1c9" toneMapped={false} />
            </mesh>
            <mesh position={[0.73, 0.32, -0.22]}>
              <boxGeometry args={[0.03, 0.1, 0.14]} />
              <meshBasicMaterial color="#fff1c9" toneMapped={false} />
            </mesh>
          </group>
        ),
      )}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Hospitals                                                           */
/* ------------------------------------------------------------------ */

function Hospital({
  position,
  ready,
  materials,
}: {
  position: [number, number, number];
  ready: boolean;
  materials: ReturnType<typeof useCityMaterials>;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const crossColor = ready ? READY : MUTED;

  useFrame((state) => {
    if (!ringRef.current || !ringMat.current) return;
    const t = state.clock.elapsedTime;
    ringRef.current.scale.setScalar(1 + Math.sin(t * 1.4) * 0.035);
    ringMat.current.opacity = ready ? 0.5 + Math.sin(t * 1.4) * 0.14 : 0.28;
  });

  return (
    <group position={position}>
      {/* Plaza */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
        <planeGeometry args={[8.4, 8.4]} />
        <meshStandardMaterial color="#f1e8f9" roughness={0.97} />
      </mesh>

      {/* Main block */}
      <mesh
        geometry={BOX}
        material={ready ? materials.hospital : materials.hospitalMuted}
        scale={[4.2, 4.4, 3.4]}
        position={[0, 2.2, 0]}
        castShadow
        receiveShadow
      />
      {/* Side wing */}
      <mesh
        geometry={BOX}
        material={ready ? materials.hospital : materials.hospitalMuted}
        scale={[1.9, 2.6, 2.6]}
        position={[-2.9, 1.3, 0.3]}
        castShadow
        receiveShadow
      />

      {/* Entrance canopy + pillars */}
      <mesh position={[0, 1.25, 2.05]} castShadow>
        <boxGeometry args={[2.6, 0.18, 1.5]} />
        <meshStandardMaterial color="#ffffff" roughness={0.6} />
      </mesh>
      <mesh position={[0, 2.0, 1.72]}>
        <boxGeometry args={[2.2, 0.22, 0.12]} />
        <meshStandardMaterial color={ready ? ORANGE : MUTED} roughness={0.6} emissive={ready ? ORANGE : "#000000"} emissiveIntensity={ready ? 0.25 : 0} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 1.1, 0.65, 2.55]} castShadow>
          <boxGeometry args={[0.12, 1.3, 0.12]} />
          <meshStandardMaterial color="#ffffff" roughness={0.6} />
        </mesh>
      ))}

      {/* Roof cross */}
      <group position={[0, 4.95, 0]} visible={ready}>
        <mesh castShadow>
          <boxGeometry args={[1.35, 0.36, 0.22]} />
          <meshStandardMaterial color={crossColor} emissive={crossColor} emissiveIntensity={0.35} roughness={0.5} />
        </mesh>
        <mesh castShadow>
          <boxGeometry args={[0.36, 1.35, 0.22]} />
          <meshStandardMaterial color={crossColor} emissive={crossColor} emissiveIntensity={0.35} roughness={0.5} />
        </mesh>
      </group>
      <group position={[0, 5.0, 0]} visible={!ready}>
        <mesh castShadow>
          <boxGeometry args={[1.1, 0.3, 0.2]} />
          <meshStandardMaterial color={crossColor} roughness={0.7} />
        </mesh>
        <mesh castShadow>
          <boxGeometry args={[0.3, 1.1, 0.2]} />
          <meshStandardMaterial color={crossColor} roughness={0.7} />
        </mesh>
      </group>

      {/* Readiness ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <ringGeometry args={[3.1, 3.42, 56]} />
        <meshBasicMaterial ref={ringMat} color={crossColor} transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.055, 0]}>
        <circleGeometry args={[3.1, 56]} />
        <meshBasicMaterial color={crossColor} transparent opacity={0.07} depthWrite={false} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Ambulance                                                           */
/* ------------------------------------------------------------------ */

const ROUTE_POINTS: Array<[number, number, number]> = [
  [-7, 0, 1.7],
  [-5, 0, 1.3],
  [-2, 0, 0.9],
  [0, 0, 0.9],
  [6, 0, 0.75],
  [10.5, 0, 0.35],
  [12.6, 0, -0.4],
  [13.1, 0, -1.4],
];

function useRoute() {
  return useMemo(
    () => new THREE.CatmullRomCurve3(ROUTE_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, "catmullrom", 0.4),
    [],
  );
}

function Ambulance({ progress }: { progress: number }) {
  const ref = useRef<THREE.Group>(null);
  const redRef = useRef<THREE.MeshBasicMaterial>(null);
  const blueRef = useRef<THREE.MeshBasicMaterial>(null);
  const glowRef = useRef<THREE.PointLight>(null);
  const poolRef = useRef<THREE.MeshBasicMaterial>(null);
  const chipRef = useRef<THREE.MeshBasicMaterial>(null);
  const tRef = useRef(0);
  const route = useRoute();
  const point = useRef(new THREE.Vector3()).current;
  const tangent = useRef(new THREE.Vector3()).current;

  const chip = useMemo(() => chipTexture("PRIORITY 1 · CARDIAC", "#ffb15e"), []);

  const halo = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const g = canvas.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,0.95)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.35)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);
  const haloRed = useRef<THREE.SpriteMaterial>(null);
  const haloBlue = useRef<THREE.SpriteMaterial>(null);

  const label = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, 512, 128);
    g.fillStyle = ORANGE;
    g.font = "700 78px system-ui, -apple-system, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("AMBULANCE", 256, 68);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, []);

  const sideLabel = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 128;
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, 1024, 128);
    g.fillStyle = "#ffffff";
    g.font = "700 84px system-ui, -apple-system, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("AMBULANCE", 512, 70);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, []);

  useFrame((state, delta) => {
    if (!ref.current) return;
    const target = THREE.MathUtils.clamp((progress - 0.1) / 0.82, 0, 1);
    tRef.current = THREE.MathUtils.damp(tRef.current, target, 4, Math.min(delta, 0.05));
    const t = tRef.current;

    route.getPointAt(t, point);
    route.getTangentAt(t, tangent);
    ref.current.position.set(point.x, 0.02, point.z);
    ref.current.rotation.y = Math.atan2(-tangent.z, tangent.x);

    const blink = Math.sin(state.clock.elapsedTime * 9) > 0;
    if (redRef.current) redRef.current.color.set(blink ? "#ff3b30" : "#6d1a16");
    if (blueRef.current) blueRef.current.color.set(blink ? "#2b3f8f" : "#3f6bff");
    if (glowRef.current) glowRef.current.color.set(blink ? "#ff4a3d" : "#5b7cff");
    if (poolRef.current) poolRef.current.color.set(blink ? "#ff4a3d" : "#5b7cff");
    if (haloRed.current) haloRed.current.opacity = blink ? 0.95 : 0.12;
    if (haloBlue.current) haloBlue.current.opacity = blink ? 0.12 : 0.95;
    if (chipRef.current) {
      const showChip = progress > 0.05 && progress < 0.5;
      chipRef.current.opacity = THREE.MathUtils.damp(chipRef.current.opacity, showChip ? 1 : 0, 8, Math.min(delta, 0.05));
    }
  });

  return (
    <group ref={ref} scale={1.12}>
      {/* Wheels */}
      {[
        [-0.82, 0.56],
        [-0.82, -0.56],
        [0.86, 0.56],
        [0.86, -0.56],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0.26, z]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.26, 0.26, 0.17, 16]} />
            <meshStandardMaterial color="#241c28" roughness={0.95} />
          </mesh>
          <mesh position={[0, 0, Math.sign(z) * 0.09]}>
            <cylinderGeometry args={[0.12, 0.12, 0.02, 12]} />
            <meshStandardMaterial color="#cfc6d8" roughness={0.5} metalness={0.3} />
          </mesh>
        </group>
      ))}

      {/* Body */}
      <RoundedBox args={[2.6, 1.52, 1.16]} radius={0.12} smoothness={3} position={[0, 1.14, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial color="#fdfaf5" roughness={0.32} metalness={0.05} clearcoat={0.65} clearcoatRoughness={0.3} />
      </RoundedBox>

      {/* Orange emergency stripe wrapping the body */}
      <mesh position={[0, 0.98, 0]}>
        <boxGeometry args={[2.62, 0.18, 1.18]} />
        <meshStandardMaterial color={ORANGE} roughness={0.55} />
      </mesh>

      {/* Windshield + side glass */}
      <mesh position={[1.285, 1.62, 0]}>
        <boxGeometry args={[0.06, 0.5, 1.0]} />
        <meshStandardMaterial color="#2d2433" roughness={0.15} metalness={0.4} />
      </mesh>
      {[1, -1].map((s) => (
        <mesh key={s} position={[0.82, 1.62, s * 0.575]}>
          <boxGeometry args={[0.72, 0.44, 0.05]} />
          <meshStandardMaterial color="#2d2433" roughness={0.15} metalness={0.4} />
        </mesh>
      ))}

      {/* Roof light bar */}
      <mesh position={[0.62, 1.93, 0]}>
        <boxGeometry args={[0.62, 0.09, 1.0]} />
        <meshStandardMaterial color="#3d2f43" roughness={0.7} />
      </mesh>
      <mesh position={[0.62, 1.99, 0.24]}>
        <boxGeometry args={[0.42, 0.11, 0.34]} />
        <meshBasicMaterial ref={redRef} color="#ff3b30" toneMapped={false} />
      </mesh>
      <mesh position={[0.62, 1.99, -0.24]}>
        <boxGeometry args={[0.42, 0.11, 0.34]} />
        <meshBasicMaterial ref={blueRef} color="#3f6bff" toneMapped={false} />
      </mesh>
      <sprite position={[0.62, 2.03, 0.24]} scale={[1.7, 1.1, 1]}>
        <spriteMaterial ref={haloRed} map={halo} color="#ff4a3d" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <sprite position={[0.62, 2.03, -0.24]} scale={[1.7, 1.1, 1]}>
        <spriteMaterial ref={haloBlue} map={halo} color="#5b7cff" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <pointLight ref={glowRef} position={[0.62, 2.15, 0]} intensity={2.2} distance={5} color="#ff4a3d" />

      {/* Emergency light pooling on the asphalt */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.62, 0.035, 0]}>
        <circleGeometry args={[1.35, 40]} />
        <meshBasicMaterial
          ref={poolRef}
          color="#ff4a3d"
          transparent
          opacity={0.1}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Case chip */}
      <Billboard position={[0, 2.85, 0]}>
        <mesh>
          <planeGeometry args={[2.3, 2.3 * 0.225]} />
          <meshBasicMaterial ref={chipRef} map={chip} transparent toneMapped={false} depthWrite={false} />
        </mesh>
      </Billboard>

      {/* Roof vent */}
      <mesh position={[-0.55, 1.94, 0]} castShadow>
        <boxGeometry args={[0.55, 0.1, 0.5]} />
        <meshStandardMaterial color="#d9d1de" roughness={0.8} />
      </mesh>

      {/* Side crosses */}
      {[1, -1].map((s) => (
        <group key={s} position={[-0.55, 1.42, s * 0.585]}>
          <mesh>
            <boxGeometry args={[0.34, 0.1, 0.03]} />
            <meshStandardMaterial color={ORANGE} roughness={0.5} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.1, 0.34, 0.03]} />
            <meshStandardMaterial color={ORANGE} roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Front lettering */}
      <mesh position={[1.302, 1.27, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.92, 0.23]} />
        <meshBasicMaterial map={label} transparent toneMapped={false} />
      </mesh>

      {/* Side lettering on the stripe */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[-0.06, 0.985, s * 0.592]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
          <planeGeometry args={[1.7, 0.15]} />
          <meshBasicMaterial map={sideLabel} transparent toneMapped={false} />
        </mesh>
      ))}

      {/* Rear doors */}
      <mesh position={[-1.302, 1.6, 0.26]}>
        <boxGeometry args={[0.02, 0.32, 0.32]} />
        <meshStandardMaterial color="#2d2433" roughness={0.2} metalness={0.3} />
      </mesh>
      <mesh position={[-1.302, 1.6, -0.26]}>
        <boxGeometry args={[0.02, 0.32, 0.32]} />
        <meshStandardMaterial color="#2d2433" roughness={0.2} metalness={0.3} />
      </mesh>
      <mesh position={[-1.302, 1.2, 0]}>
        <boxGeometry args={[0.02, 0.9, 0.02]} />
        <meshStandardMaterial color="#cfc7d6" roughness={0.6} />
      </mesh>

      {/* Bumpers, lights */}
      <mesh position={[1.31, 0.62, 0]} castShadow>
        <boxGeometry args={[0.14, 0.3, 1.12]} />
        <meshStandardMaterial color="#3d2f43" roughness={0.85} />
      </mesh>
      <mesh position={[-1.31, 0.62, 0]} castShadow>
        <boxGeometry args={[0.14, 0.3, 1.12]} />
        <meshStandardMaterial color="#3d2f43" roughness={0.85} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s}>
          <mesh position={[1.31, 0.86, s * 0.36]}>
            <boxGeometry args={[0.05, 0.16, 0.24]} />
            <meshBasicMaterial color="#fff1c9" toneMapped={false} />
          </mesh>
          <mesh position={[-1.31, 0.86, s * 0.38]}>
            <boxGeometry args={[0.05, 0.14, 0.2]} />
            <meshBasicMaterial color="#ff5a4a" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function RouteLine({ progress }: { progress: number }) {
  const route = useRoute();
  const lineRef = useRef<ComponentRef<typeof Line>>(null);
  const points = useMemo(() => route.getPoints(72).map((p) => [p.x, 0.09, p.z] as [number, number, number]), [route]);
  const visible = progress > 0.1;

  useFrame((_, delta) => {
    const mat = lineRef.current?.material as unknown as { dashOffset: number } | undefined;
    if (mat) mat.dashOffset -= delta * 0.7;
  });

  return (
    <group>
      <Line points={points} color={ORANGE} lineWidth={10} transparent opacity={visible ? 0.14 : 0} />
      <Line
        ref={lineRef}
        points={points}
        color={ORANGE}
        lineWidth={3}
        dashed
        dashSize={0.55}
        gapSize={0.35}
        transparent
        opacity={visible ? 0.9 : 0}
      />
    </group>
  );
}

function Motes() {
  const ref = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const rand = rng(77);
    const positions = new Float32Array(140 * 3);
    for (let i = 0; i < 140; i++) {
      positions[i * 3] = (rand() - 0.5) * 54;
      positions[i * 3 + 1] = 0.6 + rand() * 10;
      positions[i * 3 + 2] = (rand() - 0.5) * 34;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.position.y = Math.sin(clock.elapsedTime * 0.22) * 0.5;
    ref.current.rotation.y = clock.elapsedTime * 0.008;
  });

  return (
    <points ref={ref} geometry={geometry}>
      <pointsMaterial size={0.05} color="#fff1d8" transparent opacity={0.42} depthWrite={false} sizeAttenuation />
    </points>
  );
}

function IncidentPulse({ progress }: { progress: number }) {  const rings = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!rings.current) return;
    const t = (state.clock.elapsedTime % 2) / 2;
    rings.current.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh;
      const phase = (t + i * 0.5) % 1;
      mesh.scale.setScalar(0.5 + phase * 2.6);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.55 - phase * 0.55) * (progress > 0.05 ? 1 : 0);
    });
  });
  return (
    <group ref={rings} position={[-7, 0.05, 1.7]} rotation={[-Math.PI / 2, 0, 0]}>
      {[0, 1].map((i) => (
        <mesh key={i}>
          <ringGeometry args={[0.42, 0.55, 40]} />
          <meshBasicMaterial color={ORANGE} transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.5, 32]} />
        <meshBasicMaterial color={ORANGE} transparent opacity={0.18} depthWrite={false} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Camera                                                              */
/* ------------------------------------------------------------------ */

const KEYS = [
  { pos: [-5, 27, 42], look: [-3, 2, -9] },
  { pos: [-10.5, 7.6, 14.5], look: [-5, 0.8, -1] },
  { pos: [-9, 7.2, 13], look: [3.5, 1.4, -7] },
  { pos: [1.5, 6.0, 12], look: [5.5, 0.9, -3] },
  { pos: [8.5, 5.0, 9.5], look: [12.5, 1.8, -6] },
  { pos: [10.5, 6.2, 12], look: [13.6, 2.4, -5] },
] as const;

function CameraRig({ progress, reducedMotion }: SceneProps) {
  const smooth = useRef(0);
  const pointer = useRef(new THREE.Vector2());
  const look = useRef(new THREE.Vector3(KEYS[0].look[0], KEYS[0].look[1], KEYS[0].look[2]));
  const lookTarget = useRef(new THREE.Vector3()).current;

  useFrame(({ camera, pointer: p }, delta) => {
    const dt = Math.min(delta, 0.05);
    const goal = reducedMotion ? 0.4 : progress;
    smooth.current = THREE.MathUtils.damp(smooth.current, goal, 5, dt);
    const sway = reducedMotion ? 0 : 1;
    pointer.current.x += (p.x - pointer.current.x) * (1 - Math.exp(-3 * dt));
    pointer.current.y += (p.y - pointer.current.y) * (1 - Math.exp(-3 * dt));
    const p2 = smooth.current;

    const scaled = p2 * (KEYS.length - 1);
    const i = Math.min(Math.floor(scaled), KEYS.length - 2);
    const f = THREE.MathUtils.smoothstep(scaled - i, 0, 1);
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const lerp = (x: number, y: number) => x + (y - x) * f;

    camera.position.set(
      lerp(a.pos[0], b.pos[0]) + pointer.current.x * 1.1 * sway,
      lerp(a.pos[1], b.pos[1]) + pointer.current.y * 0.4 * sway,
      lerp(a.pos[2], b.pos[2]),
    );
    lookTarget.set(
      lerp(a.look[0], b.look[0]) + pointer.current.x * 0.5 * sway,
      lerp(a.look[1], b.look[1]) + pointer.current.y * 0.25 * sway,
      lerp(a.look[2], b.look[2]),
    );
    look.current.lerp(lookTarget, 1 - Math.exp(-6 * dt));
    camera.lookAt(look.current);
  });
  return null;
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export function CityScene({ progress, reducedMotion }: SceneProps) {
  const materials = useCityMaterials();
  const compareVisible = progress > 0.26 && progress < 0.47;
  const arrivalVisible = progress > 0.8;

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: KEYS[0].pos, fov: 40, near: 0.1, far: 180 }}
      gl={{ antialias: true, alpha: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.12;
      }}
      style={{ background: "transparent" }}
    >
      <fog attach="fog" args={[LAVENDER_FOG, 46, 108]} />

      <hemisphereLight args={["#fff3e6", "#c3a9e6", 0.85]} />
      <ambientLight intensity={0.22} />
      <directionalLight
        castShadow
        position={[20, 28, 16]}
        intensity={2.1}
        color="#fff1df"
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.04}
        shadow-camera-left={-42}
        shadow-camera-right={42}
        shadow-camera-top={42}
        shadow-camera-bottom={-42}
        shadow-camera-near={1}
        shadow-camera-far={120}
      />
      <directionalLight position={[-16, 14, -20]} intensity={0.5} color="#b79bf0" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[150, 150]} />
        <meshStandardMaterial color="#efe8f7" roughness={1} />
      </mesh>

      <Roads />
      <Buildings materials={materials} />
      <Trees />
      <StreetLamps />
      <ParkedTraffic />
      <Hospital position={HOSPITALS[0].position} ready={false} materials={materials} />
      <Hospital position={HOSPITALS[1].position} ready={true} materials={materials} />
      <Chip text="NO ICU · NO CARDIOLOGIST" accent="#ff8a6b" position={[-3, 6.4, -8]} width={4.2} visible={compareVisible} />
      <Chip text="ICU · CARDIOLOGIST READY" accent="#43d68b" position={[14, 6.4, -7]} width={4.2} visible={compareVisible || arrivalVisible} />
      <IncidentPulse progress={progress} />
      <RouteLine progress={progress} />
      <Ambulance progress={progress} />
      <Motes />

      <CameraRig progress={progress} reducedMotion={reducedMotion} />
    </Canvas>
  );
}
