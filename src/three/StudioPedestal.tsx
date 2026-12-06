import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';

interface StudioPedestalProps {
  visible: boolean;
  showGrid: boolean;
  glowColor: string;
  glowIntensity: number;
  isSoftwareGl: boolean;
}

/**
 * Sleek dark metallic beveled cylindrical podium with dual concentric
 * glowing neon purple rings, soft contact shadow, and subtle floor bounce
 * matching the reference image's hero stage.
 */
export const StudioPedestal: React.FC<StudioPedestalProps> = ({
  visible,
  showGrid,
  glowColor,
  glowIntensity,
  isSoftwareGl,
}) => {
  const glowFloorTex = useMemo(() => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
    g.addColorStop(0, 'rgba(138, 72, 255, 0.58)');
    g.addColorStop(0.42, 'rgba(120, 43, 255, 0.25)');
    g.addColorStop(0.74, 'rgba(72, 24, 168, 0.08)');
    g.addColorStop(1, 'rgba(11, 9, 21, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  const shadowTex = useMemo(() => {
    const size = 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size * 0.48);
    g.addColorStop(0, 'rgba(5, 3, 12, 0.72)');
    g.addColorStop(0.55, 'rgba(5, 3, 12, 0.28)');
    g.addColorStop(1, 'rgba(5, 3, 12, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  }, []);

  useEffect(() => {
    return () => {
      glowFloorTex.dispose();
      shadowTex.dispose();
    };
  }, [glowFloorTex, shadowTex]);

  const clampedGlow = Math.max(0.2, glowIntensity);

  return (
    <group position={[0, -1.04, 0]}>
      {/* Dark reflective studio floor disk */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.15, 0]} receiveShadow={!isSoftwareGl}>
        <circleGeometry args={[11, 48]} />
        <meshStandardMaterial color="#0A0814" roughness={0.56} metalness={0.35} />
      </mesh>

      {/* Optional toggleable futuristic purple studio grid */}
      {showGrid && (
        <gridHelper args={[14, 28, '#782BFF', '#251D44']} position={[0, -0.135, 0]} />
      )}

      {visible && (
        <group>
          {/* Ambient violet bounce halo spread across the studio floor */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.13, 0]}>
            <planeGeometry args={[4.8, 4.8]} />
            <meshBasicMaterial
              map={glowFloorTex}
              color={glowColor}
              transparent
              depthWrite={false}
              opacity={Math.min(0.85, 0.42 + clampedGlow * 0.28)}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Lower base metallic ring tier */}
          <mesh position={[0, -0.095, 0]} receiveShadow={!isSoftwareGl}>
            <cylinderGeometry args={[1.18, 1.24, 0.08, 64]} />
            <meshStandardMaterial color="#120F20" roughness={0.28} metalness={0.86} />
          </mesh>

          {/* Bottom glowing outer neon LED rim */}
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.12, 0]}>
            <torusGeometry args={[1.22, 0.017, 12, 72]} />
            <meshStandardMaterial
              color="#FFFFFF"
              emissive={glowColor}
              emissiveIntensity={2.2 * clampedGlow}
              roughness={0.1}
            />
          </mesh>

          {/* Upper main obsidian bevel podium */}
          <mesh position={[0, -0.025, 0]} receiveShadow={!isSoftwareGl}>
            <cylinderGeometry args={[1.05, 1.15, 0.09, 64]} />
            <meshStandardMaterial color="#161326" roughness={0.22} metalness={0.88} />
          </mesh>

          {/* Dark satin turntable top plate */}
          <mesh position={[0, 0.021, 0]} receiveShadow={!isSoftwareGl}>
            <cylinderGeometry args={[0.98, 0.99, 0.012, 64]} />
            <meshStandardMaterial color="#100D1D" roughness={0.34} metalness={0.62} />
          </mesh>

          {/* Inner bright neon ring embedded into top deck */}
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.026, 0]}>
            <torusGeometry args={[1.01, 0.014, 12, 72]} />
            <meshStandardMaterial
              color="#F5EEFF"
              emissive={glowColor}
              emissiveIntensity={2.5 * clampedGlow}
              roughness={0.08}
            />
          </mesh>

          {/* Subtle mid-groove secondary rim */}
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.048, 0]}>
            <torusGeometry args={[1.135, 0.008, 8, 64]} />
            <meshStandardMaterial
              color="#C4B5FD"
              emissive={glowColor}
              emissiveIntensity={1.2 * clampedGlow}
            />
          </mesh>

          {/* Soft grounding contact shadow cast by the floating garment */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
            <planeGeometry args={[1.55, 1.15]} />
            <meshBasicMaterial map={shadowTex} transparent depthWrite={false} opacity={0.68} />
          </mesh>
        </group>
      )}
    </group>
  );
};
