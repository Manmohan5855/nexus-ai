import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { useUIStore } from '@/stores/uiStore';
import { detectWebGLSupport } from '@/utils/cn';

interface ClusterPoint {
  position: [number, number, number];
  color: string;
}

function generateDemoClusterPoints(): ClusterPoint[] {
  const centers: Array<{ c: [number, number, number]; color: string }> = [
    { c: [-1.1, 0.7, 0.6], color: '#00D4FF' },
    { c: [1.1, -0.5, -0.7], color: '#8B5CF6' },
    { c: [0.1, 0.9, -1.0], color: '#10B981' },
  ];

  const points: ClusterPoint[] = [];
  centers.forEach((cluster, ci) => {
    for (let i = 0; i < 40; i++) {
      const s1 = Math.sin((ci * 100 + i + 1) * 12.9898) * 43758.5453;
      const s2 = Math.sin((ci * 100 + i + 2) * 78.233) * 43758.5453;
      const s3 = Math.sin((ci * 100 + i + 3) * 39.425) * 43758.5453;
      const dx = (s1 - Math.floor(s1) - 0.5) * 1.1;
      const dy = (s2 - Math.floor(s2) - 0.5) * 1.1;
      const dz = (s3 - Math.floor(s3) - 0.5) * 1.1;
      points.push({
        position: [cluster.c[0] + dx, cluster.c[1] + dy, cluster.c[2] + dz],
        color: cluster.color,
      });
    }
  });
  return points;
}

function ClusterCloud({ points }: { points: ClusterPoint[] }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.2;
    }
  });

  return (
    <group ref={groupRef}>
      <gridHelper args={[4.5, 9, '#1E293B', '#0F172A']} position={[0, -1.5, 0]} />
      {points.map((pt, idx) => (
        <mesh key={idx} position={pt.position}>
          <sphereGeometry args={[0.055, 10, 10]} />
          <meshStandardMaterial color={pt.color} emissive={pt.color} emissiveIntensity={0.35} />
        </mesh>
      ))}
    </group>
  );
}

export function Analytics3DPreviewCanvas({ className }: { className?: string }) {
  const reducedMotion = useUIStore((s) => s.reducedMotion);
  const [webglReady, setWebglReady] = useState(false);
  const points = useMemo(() => generateDemoClusterPoints(), []);

  useEffect(() => {
    setWebglReady(detectWebGLSupport());
  }, []);

  if (reducedMotion || !webglReady) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-slate-800/80 bg-[#050816]/80 p-6 ${className ?? ''}`}
      >
        <div className="text-center space-y-2">
          <div className="flex justify-center gap-3">
            <span className="h-3 w-3 rounded-full bg-[#00D4FF]" />
            <span className="h-3 w-3 rounded-full bg-[#8B5CF6]" />
            <span className="h-3 w-3 rounded-full bg-[#10B981]" />
          </div>
          <p className="text-xs text-[#94A3B8]">
            3D Cluster Preview (2D lightweight mode active)
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      <Canvas camera={{ position: [3.2, 2.2, 3.6], fov: 45 }} dpr={[1, 1.5]}>
        <ambientLight intensity={0.7} />
        <pointLight position={[5, 5, 5]} intensity={1.2} />
        <ClusterCloud points={points} />
        <OrbitControls enableZoom={false} autoRotate={false} />
      </Canvas>
    </div>
  );
}
