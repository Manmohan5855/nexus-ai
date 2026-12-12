import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useUIStore } from '@/stores/uiStore';
import { detectWebGLSupport } from '@/utils/cn';

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aScale;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vec3 pos = position;
    float wave = sin(uTime * 0.9 + pos.x * 2.2 + pos.y * 1.7) * 0.045;
    pos += normalize(pos) * wave;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aScale * uPixelRatio * (46.0 / max(-mvPosition.z, 1.0));
    vAlpha = clamp(0.45 + 0.55 * sin(uTime * 1.4 + pos.z * 3.0), 0.25, 1.0);
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float glow = pow(1.0 - dist * 2.0, 2.2);
    gl_FragColor = vec4(vColor, glow * vAlpha);
  }
`;

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function NeuralBrainScene({ particleCount }: { particleCount: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const shaderMatRef = useRef<THREE.ShaderMaterial>(null);

  const { particleGeo, nodePositions, lineGeo, floatingGeo } = useMemo(() => {
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const scales = new Float32Array(particleCount);
    const cyan = new THREE.Color('#00D4FF');
    const violet = new THREE.Color('#8B5CF6');
    const emerald = new THREE.Color('#10B981');

    for (let i = 0; i < particleCount; i++) {
      const u = seededUnit(i + 1);
      const v = seededUnit(i + 1001);
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 1.65 + (seededUnit(i + 2001) - 0.5) * 0.28;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const mixFactor = seededUnit(i + 3001);
      const c = mixFactor > 0.88 ? emerald : cyan.clone().lerp(violet, mixFactor);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      scales[i] = 1.2 + seededUnit(i + 4001) * 2.1;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    pGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

    const nodes: THREE.Vector3[] = [];
    const nodeCount = 34;
    for (let i = 0; i < nodeCount; i++) {
      const golden = Math.PI * (3 - Math.sqrt(5));
      const y = 1 - (i / (nodeCount - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = golden * i;
      const r = 1.32;
      nodes.push(
        new THREE.Vector3(
          Math.cos(angle) * radiusAtY * r,
          y * r,
          Math.sin(angle) * radiusAtY * r
        )
      );
    }

    const segments: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].distanceTo(nodes[j]) < 1.15) {
          segments.push(
            nodes[i].x,
            nodes[i].y,
            nodes[i].z,
            nodes[j].x,
            nodes[j].y,
            nodes[j].z
          );
        }
      }
    }
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));

    const floatCount = 90;
    const floatPos = new Float32Array(floatCount * 3);
    for (let i = 0; i < floatCount; i++) {
      const a = seededUnit(i + 6001) * Math.PI * 2;
      const b = Math.acos(2 * seededUnit(i + 7001) - 1);
      const rad = 2.25 + seededUnit(i + 8001) * 0.9;
      floatPos[i * 3] = rad * Math.sin(b) * Math.cos(a);
      floatPos[i * 3 + 1] = rad * Math.sin(b) * Math.sin(a);
      floatPos[i * 3 + 2] = rad * Math.cos(b);
    }
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(floatPos, 3));

    return { particleGeo: pGeo, nodePositions: nodes, lineGeo: lGeo, floatingGeo: fGeo };
  }, [particleCount]);

  useFrame((state, delta) => {
    if (shaderMatRef.current) {
      shaderMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    }
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.16;
      const targetX = state.pointer.y * 0.28;
      const targetZ = -state.pointer.x * 0.18;
      groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, targetX, 0.05);
      groupRef.current.rotation.z = THREE.MathUtils.lerp(groupRef.current.rotation.z, targetZ, 0.05);
    }
  });

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, 2) : 1 },
    }),
    []
  );

  return (
    <group ref={groupRef}>
      <mesh>
        <icosahedronGeometry args={[1.05, 2]} />
        <meshBasicMaterial color="#00D4FF" wireframe transparent opacity={0.14} />
      </mesh>

      <lineSegments geometry={lineGeo}>
        <lineBasicMaterial color="#8B5CF6" transparent opacity={0.42} />
      </lineSegments>

      {nodePositions.map((pos, idx) => (
        <mesh key={idx} position={[pos.x, pos.y, pos.z]}>
          <sphereGeometry args={[0.042, 10, 10]} />
          <meshBasicMaterial color={idx % 3 === 0 ? '#00D4FF' : '#8B5CF6'} />
        </mesh>
      ))}

      <points geometry={particleGeo}>
        <shaderMaterial
          ref={shaderMatRef}
          vertexShader={PARTICLE_VERTEX_SHADER}
          fragmentShader={PARTICLE_FRAGMENT_SHADER}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      <points geometry={floatingGeo}>
        <pointsMaterial color="#00D4FF" size={0.04} transparent opacity={0.65} sizeAttenuation />
      </points>
    </group>
  );
}

class WebGLErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function NeuralFallbackVisual() {
  return (
    <div
      className="relative flex h-full w-full items-center justify-center"
      aria-label="Interactive AI Neural Sphere visualization"
    >
      <div className="absolute h-64 w-64 rounded-full bg-gradient-to-tr from-[#00D4FF]/25 via-[#8B5CF6]/25 to-[#10B981]/20 blur-3xl" />
      <svg viewBox="0 0 260 260" className="relative h-72 w-72 drop-shadow-[0_0_24px_rgba(0,212,255,0.28)]">
        <defs>
          <radialGradient id="orb-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#00D4FF" stopOpacity="0.35" />
            <stop offset="65%" stopColor="#8B5CF6" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#050816" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="130" cy="130" r="108" fill="url(#orb-core)" stroke="#00D4FF" strokeOpacity="0.3" strokeWidth="1" />
        <ellipse cx="130" cy="130" rx="108" ry="42" fill="none" stroke="#8B5CF6" strokeOpacity="0.35" strokeWidth="1" />
        <ellipse cx="130" cy="130" rx="42" ry="108" fill="none" stroke="#00D4FF" strokeOpacity="0.35" strokeWidth="1" />
        {[
          [130, 50],
          [190, 90],
          [180, 170],
          [130, 210],
          [75, 170],
          [70, 90],
          [130, 130],
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <line x1="130" y1="130" x2={cx} y2={cy} stroke="#00D4FF" strokeOpacity="0.3" strokeWidth="1" />
            <circle cx={cx} cy={cy} r={idx === 6 ? 7 : 4.5} fill={idx % 2 === 0 ? '#00D4FF' : '#8B5CF6'} />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function NeuralSphereCanvas({ className }: { className?: string }) {
  const reducedMotion = useUIStore((s) => s.reducedMotion);
  const [webglReady, setWebglReady] = useState(false);

  useEffect(() => {
    setWebglReady(detectWebGLSupport());
  }, []);

  const particleCount = useMemo(() => {
    if (typeof navigator !== 'undefined' && 'deviceMemory' in navigator) {
      const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
      return mem <= 4 ? 1200 : 2400;
    }
    return 2000;
  }, []);

  if (reducedMotion || !webglReady) {
    return (
      <div className={className}>
        <NeuralFallbackVisual />
      </div>
    );
  }

  return (
    <div className={className}>
      <WebGLErrorBoundary fallback={<NeuralFallbackVisual />}>
        <Canvas
          camera={{ position: [0, 0, 5.2], fov: 45 }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        >
          <ambientLight intensity={0.6} />
          <pointLight position={[4, 4, 4]} color="#00D4FF" intensity={1.4} />
          <pointLight position={[-4, -3, -2]} color="#8B5CF6" intensity={1.2} />
          <NeuralBrainScene particleCount={particleCount} />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
}
