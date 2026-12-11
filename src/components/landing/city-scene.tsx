"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, Line, RoundedBox } from "@react-three/drei";
import * as THREE from "three";

/**
 * A stylised Mumbai for the landing page. Not a map, not a game: a calm,
 * geometric model of a city with a road grid, hospital blocks and one
 * ambulance route. All geometry is procedural — no external assets.
 *
 * `progress` (0..1) is driven by scroll and moves the camera through the
 * five story beats. The scene is mounted once and reused.
 */

type SceneProps = { progress: number; reducedMotion: boolean };

const LAVENDER = "#d7c2fa";
const PLUM = "#35012b";
const ORANGE = "#e24b2f";
const READY = "#1f8a5b";
const MUTED = "#8a6f86";

/** Deterministic pseudo-random so the city looks the same every load. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function City({ progress }: { progress: number }) {
  const buildings = useMemo(() => {
    const rand = rng(42);
    const out: Array<{ x: number; z: number; w: number; h: number; d: number; tone: number }> = [];
    for (let i = 0; i < 150; i++) {
      const x = (rand() - 0.5) * 44;
      const z = (rand() - 0.5) * 44;
      // keep the main avenue clear
      if (Math.abs(x) < 3.2 || Math.abs(z) < 3.2) continue;
      const h = 0.6 + rand() * 5.2;
      out.push({ x, z, w: 0.9 + rand() * 1.7, h, d: 0.9 + rand() * 1.7, tone: rand() });
    }
    return out;
  }, []);

  return (
    <group>
      {buildings.map((b, i) => (
        <RoundedBox
          key={i}
          args={[b.w, b.h, b.d]}
          radius={0.06}
          smoothness={2}
          position={[b.x, b.h / 2, b.z]}
        >
          <meshStandardMaterial
            color={b.tone > 0.82 ? "#efe6fd" : b.tone > 0.5 ? "#e6d8fb" : "#dccbf8"}
            roughness={0.85}
            metalness={0}
          />
        </RoundedBox>
      ))}
    </group>
  );
}

function RoadGrid() {
  const lines = useMemo(() => {
    const out: Array<[[number, number, number], [number, number, number]]> = [];
    for (let i = -5; i <= 5; i++) {
      const p = i * 4.4;
      out.push([
        [-22, 0.01, p],
        [22, 0.01, p],
      ]);
      out.push([
        [p, 0.01, -22],
        [p, 0.01, 22],
      ]);
    }
    return out;
  }, []);

  return (
    <group>
      {lines.map((pts, i) => (
        <Line key={i} points={pts} color="#ffffff" lineWidth={1.4} transparent opacity={0.85} />
      ))}
    </group>
  );
}

function Hospital({
  position,
  ready,
  label,
  highlight,
}: {
  position: [number, number, number];
  ready: boolean;
  label: string;
  highlight: number;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (ringRef.current) {
      const t = state.clock.elapsedTime;
      const s = 1 + Math.sin(t * 1.6) * 0.06;
      ringRef.current.scale.setScalar(s);
    }
  });

  return (
    <group position={position}>
      <RoundedBox args={[2.6, 2.2, 2.6]} radius={0.14} smoothness={3} position={[0, 1.1, 0]}>
        <meshStandardMaterial color={ready ? "#ffffff" : "#e9e2f2"} roughness={0.6} />
      </RoundedBox>
      {/* Cross */}
      <mesh position={[0, 2.45, 0]}>
        <boxGeometry args={[0.9, 0.26, 0.26]} />
        <meshStandardMaterial color={ready ? READY : MUTED} />
      </mesh>
      <mesh position={[0, 2.45, 0]}>
        <boxGeometry args={[0.26, 0.9, 0.26]} />
        <meshStandardMaterial color={ready ? READY : MUTED} />
      </mesh>
      {/* Readiness ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[2.1, 2.35, 48]} />
        <meshBasicMaterial color={ready ? READY : MUTED} transparent opacity={0.25 + highlight * 0.6} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function Ambulance({ progress }: { progress: number }) {
  const ref = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.MeshBasicMaterial>(null);

  // Route: from the incident (west) to the capable hospital (east)
  const curve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-9, 0.35, 3.5),
        new THREE.Vector3(-4, 0.35, 2.2),
        new THREE.Vector3(0, 0.35, 0),
        new THREE.Vector3(4.5, 0.35, -2.4),
        new THREE.Vector3(9, 0.35, -3.6),
      ]),
    [],
  );

  useFrame((state) => {
    if (!ref.current) return;
    const t = THREE.MathUtils.clamp((progress - 0.45) / 0.4, 0, 1);
    const p = curve.getPoint(t);
    ref.current.position.copy(p);
    const tangent = curve.getTangent(t);
    ref.current.rotation.y = Math.atan2(tangent.x, tangent.z);

    if (lightRef.current) {
      const blink = Math.sin(state.clock.elapsedTime * 6) > 0;
      lightRef.current.color.set(blink ? ORANGE : "#ffffff");
    }
  });

  return (
    <group ref={ref}>
      <RoundedBox args={[1.5, 0.62, 0.8]} radius={0.1} smoothness={3} position={[0, 0.31, 0]}>
        <meshStandardMaterial color="#ffffff" roughness={0.5} />
      </RoundedBox>
      <mesh position={[0.15, 0.72, 0]}>
        <boxGeometry args={[0.5, 0.16, 0.5]} />
        <meshBasicMaterial ref={lightRef} color={ORANGE} toneMapped={false} />
      </mesh>
      <mesh position={[-0.2, 0.36, 0]}>
        <boxGeometry args={[0.5, 0.2, 0.82]} />
        <meshStandardMaterial color={ORANGE} roughness={0.6} />
      </mesh>
    </group>
  );
}

function RouteLine({ progress }: { progress: number }) {
  const points = useMemo(
    () => [
      [-9, 0.12, 3.5],
      [-4, 0.12, 2.2],
      [0, 0.12, 0],
      [4.5, 0.12, -2.4],
      [9, 0.12, -3.6],
    ] as [number, number, number][],
    [],
  );
  const visible = progress > 0.28;
  return (
    <Line
      points={points}
      color={ORANGE}
      lineWidth={3}
      dashed
      dashSize={0.5}
      gapSize={0.3}
      transparent
      opacity={visible ? 0.9 : 0}
    />
  );
}

function IncidentPulse({ progress }: { progress: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!ref.current) return;
    const t = (state.clock.elapsedTime % 2) / 2;
    const s = 0.4 + t * 2.4;
    ref.current.scale.setScalar(s);
    const mat = ref.current.material as THREE.MeshBasicMaterial | undefined;
    if (mat) mat.opacity = Math.max(0, 0.5 - t * 0.5) * (progress > 0.15 ? 1 : 0);
  });
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} position={[-9, 0.05, 3.5]}>
      <ringGeometry args={[0.5, 0.62, 40]} />
      <meshBasicMaterial color={ORANGE} transparent opacity={0.5} side={THREE.DoubleSide} />
    </mesh>
  );
}

function CameraRig({ progress, reducedMotion }: SceneProps) {
  useFrame((state) => {
    const cam = state.camera;
    const p = reducedMotion ? 0.35 : progress;

    // Five beats: wide city → incident → hospital choice → route → arrival
    const keyframes = [
      { pos: [0, 20, 30], look: [0, 0, 0] },
      { pos: [-6, 9, 14], look: [-6, 0, 2] },
      { pos: [2, 8, 12], look: [4, 0, -2] },
      { pos: [6, 6, 9], look: [6, 0, -3] },
      { pos: [10, 4.5, 7], look: [9, 1, -3.6] },
    ];

    const scaled = p * (keyframes.length - 1);
    const i = Math.min(Math.floor(scaled), keyframes.length - 2);
    const f = scaled - i;
    const a = keyframes[i];
    const b = keyframes[i + 1];
    const lerp = (x: number, y: number) => x + (y - x) * f;

    cam.position.set(
      lerp(a.pos[0], b.pos[0]),
      lerp(a.pos[1], b.pos[1]),
      lerp(a.pos[2], b.pos[2]),
    );
    const target = new THREE.Vector3(
      lerp(a.look[0], b.look[0]),
      lerp(a.look[1], b.look[1]),
      lerp(a.look[2], b.look[2]),
    );
    cam.lookAt(target);
  });
  return null;
}

export function CityScene({ progress, reducedMotion }: SceneProps) {
  return (
    <Canvas
      dpr={[1, 1.8]}
      camera={{ position: [0, 20, 30], fov: 42, near: 0.1, far: 200 }}
      gl={{ antialias: true, alpha: true }}
      style={{ background: "transparent" }}
    >
      <ambientLight intensity={0.85} color="#ffffff" />
      <directionalLight position={[12, 22, 10]} intensity={1.15} color="#fff6ee" />
      <directionalLight position={[-14, 10, -8]} intensity={0.35} color={LAVENDER} />

      <fog attach="fog" args={[LAVENDER, 34, 78]} />

      <Float speed={reducedMotion ? 0 : 0.6} rotationIntensity={0} floatIntensity={0.25}>
        <group position={[0, -1.5, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
            <planeGeometry args={[90, 90]} />
            <meshStandardMaterial color="#efe6fd" roughness={1} />
          </mesh>
          <RoadGrid />
          <City progress={progress} />
          <IncidentPulse progress={progress} />
          <RouteLine progress={progress} />
          <Ambulance progress={progress} />
          {/* Nearest but unavailable */}
          <Hospital position={[-2.5, 0, 5.5]} ready={false} label="Nearest" highlight={0} />
          {/* Farther but capable */}
          <Hospital position={[9, 0, -3.6]} ready={true} label="Capable" highlight={progress > 0.5 ? 1 : 0.3} />
          <Hospital position={[4, 0, 8]} ready={true} label="Capable" highlight={0.2} />
        </group>
      </Float>

      <CameraRig progress={progress} reducedMotion={reducedMotion} />
    </Canvas>
  );
}
