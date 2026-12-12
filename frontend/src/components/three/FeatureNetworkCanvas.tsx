import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import { detectWebGLSupport } from '@/utils/cn';

interface NetworkData {
  nodes: Array<{ id: string; x: number; y: number; z: number }>;
  edges: Array<{ source: string; target: string; correlation: number }>;
}

export function FeatureNetworkCanvas({ network }: { network: NetworkData }) {
  const webgl = useMemo(() => detectWebGLSupport(), []);
  const nodeMap = useMemo(() => {
    const map = new Map<string, [number, number, number]>();
    network.nodes.forEach((n) => map.set(n.id, [n.x, n.y, n.z]));
    return map;
  }, [network]);

  if (!webgl) {
    return (
      <div className="p-6 text-xs text-[#94A3B8]">
        <p className="font-semibold text-white mb-2">Feature Relationship Edges (WebGL Fallback):</p>
        <ul className="space-y-1">
          {network.edges.map((e, idx) => (
            <li key={idx}>
              {e.source} ↔ {e.target}: r = {e.correlation}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="h-[460px] w-full rounded-xl bg-[#050816]">
      <Canvas camera={{ position: [0, 0, 5.8], fov: 48 }}>
        <ambientLight intensity={0.8} />
        <pointLight position={[5, 5, 5]} intensity={1.2} />
        {network.edges.map((edge, idx) => {
          const p1 = nodeMap.get(edge.source);
          const p2 = nodeMap.get(edge.target);
          if (!p1 || !p2) return null;
          return (
            <Line
              key={idx}
              points={[p1, p2]}
              color={edge.correlation >= 0 ? '#00D4FF' : '#8B5CF6'}
              lineWidth={Math.max(1, Math.abs(edge.correlation) * 3)}
              transparent
              opacity={0.75}
            />
          );
        })}
        {network.nodes.map((node) => (
          <group key={node.id} position={[node.x, node.y, node.z]}>
            <mesh>
              <sphereGeometry args={[0.14, 16, 16]} />
              <meshStandardMaterial color="#10B981" emissive="#10B981" emissiveIntensity={0.35} />
            </mesh>
            <Html distanceFactor={8} position={[0, 0.22, 0]} center>
              <span className="rounded bg-[#0B1120]/90 px-1.5 py-0.5 text-[10px] font-mono text-white border border-slate-700 whitespace-nowrap">
                {node.id}
              </span>
            </Html>
          </group>
        ))}
        <OrbitControls enableDamping />
      </Canvas>
    </div>
  );
}
