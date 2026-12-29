import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AircraftId, flightTelemetry } from '../store/useFlightStore';

/**
 * Handcrafted low-poly Bush Prop Plane (warm cream & terracotta).
 * Faces -Z in local space.
 */
const PropPlaneModel: React.FC = () => {
  const propRef = useRef<THREE.Group>(null);
  const rudderRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    if (propRef.current) {
      const spin = 16 + flightTelemetry.throttle * 34;
      propRef.current.rotation.z += spin * delta;
    }
    if (rudderRef.current) {
      rudderRef.current.rotation.y = THREE.MathUtils.lerp(
        rudderRef.current.rotation.y,
        flightTelemetry.yawInput * 0.35 + flightTelemetry.rollInput * 0.15,
        0.15
      );
    }
  });

  return (
    <group scale={0.62}>
      {/* Main fuselage */}
      <mesh position={[0, 0, -0.3]} castShadow>
        <boxGeometry args={[1.05, 1.05, 3.2]} />
        <meshStandardMaterial color="#f5efe2" flatShading roughness={0.65} />
      </mesh>

      {/* Rear tapered tail boom */}
      <mesh position={[0, 0.08, 2.35]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.58, 0.22, 2.4, 6]} />
        <meshStandardMaterial color="#f5efe2" flatShading roughness={0.65} />
      </mesh>

      {/* Nose cowling (terracotta red) */}
      <mesh position={[0, -0.04, -2.2]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.42, 0.56, 0.9, 8]} />
        <meshStandardMaterial color="#c95b42" flatShading roughness={0.55} />
      </mesh>

      {/* Accent stripe along fuselage */}
      <mesh position={[0, -0.02, -0.3]}>
        <boxGeometry args={[1.08, 0.2, 3.1]} />
        <meshStandardMaterial color="#c95b42" flatShading roughness={0.55} />
      </mesh>

      {/* Tinted cockpit windshield */}
      <mesh position={[0, 0.38, -1.15]} rotation={[0.45, 0, 0]}>
        <boxGeometry args={[0.92, 0.55, 0.95]} />
        <meshStandardMaterial color="#384d5e" roughness={0.2} metalness={0.35} />
      </mesh>

      {/* Side windows */}
      <mesh position={[0, 0.25, -0.35]}>
        <boxGeometry args={[1.07, 0.4, 1.25]} />
        <meshStandardMaterial color="#384d5e" roughness={0.2} metalness={0.35} />
      </mesh>

      {/* High wing */}
      <mesh position={[0, 0.68, -0.4]} castShadow>
        <boxGeometry args={[8.6, 0.16, 1.35]} />
        <meshStandardMaterial color="#f5efe2" flatShading roughness={0.6} />
      </mesh>
      {/* Wingtip accents */}
      <mesh position={[-4.25, 0.68, -0.4]}>
        <boxGeometry args={[0.45, 0.17, 1.36]} />
        <meshStandardMaterial color="#c95b42" flatShading roughness={0.55} />
      </mesh>
      <mesh position={[4.25, 0.68, -0.4]}>
        <boxGeometry args={[0.45, 0.17, 1.36]} />
        <meshStandardMaterial color="#c95b42" flatShading roughness={0.55} />
      </mesh>

      {/* Wing struts */}
      <mesh position={[-1.4, 0.1, -0.35]} rotation={[0, 0, -0.62]}>
        <cylinderGeometry args={[0.04, 0.04, 1.9, 5]} />
        <meshStandardMaterial color="#4a4a4a" />
      </mesh>
      <mesh position={[1.4, 0.1, -0.35]} rotation={[0, 0, 0.62]}>
        <cylinderGeometry args={[0.04, 0.04, 1.9, 5]} />
        <meshStandardMaterial color="#4a4a4a" />
      </mesh>

      {/* Horizontal stabilizer */}
      <mesh position={[0, 0.28, 3.25]} castShadow>
        <boxGeometry args={[2.9, 0.1, 0.72]} />
        <meshStandardMaterial color="#f5efe2" flatShading roughness={0.6} />
      </mesh>

      {/* Vertical stabilizer & rudder */}
      <mesh ref={rudderRef} position={[0, 0.85, 3.2]} castShadow>
        <boxGeometry args={[0.12, 1.25, 0.9]} />
        <meshStandardMaterial color="#c95b42" flatShading roughness={0.55} />
      </mesh>

      {/* Fixed landing gear */}
      <mesh position={[-0.7, -0.78, -0.7]} rotation={[0, 0, 0.35]}>
        <cylinderGeometry args={[0.045, 0.045, 0.75, 5]} />
        <meshStandardMaterial color="#3c3c3c" />
      </mesh>
      <mesh position={[0.7, -0.78, -0.7]} rotation={[0, 0, -0.35]}>
        <cylinderGeometry args={[0.045, 0.045, 0.75, 5]} />
        <meshStandardMaterial color="#3c3c3c" />
      </mesh>
      <mesh position={[-0.88, -1.06, -0.7]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.24, 0.24, 0.16, 10]} />
        <meshStandardMaterial color="#2a2a2a" roughness={0.9} />
      </mesh>
      <mesh position={[0.88, -1.06, -0.7]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.24, 0.24, 0.16, 10]} />
        <meshStandardMaterial color="#2a2a2a" roughness={0.9} />
      </mesh>

      {/* Propeller assembly */}
      <group ref={propRef} position={[0, -0.04, -2.72]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.18, 0.36, 8]} />
          <meshStandardMaterial color="#3a3a3a" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh>
          <boxGeometry args={[1.95, 0.14, 0.04]} />
          <meshStandardMaterial color="#2b2623" roughness={0.5} />
        </mesh>
        {/* Subtle translucent prop blur disc */}
        <mesh>
          <circleGeometry args={[0.98, 20]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.14} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
};

/**
 * Sleek pearl-white & sky-blue Soaring Glider with long wingspan & T-tail.
 */
const GliderModel: React.FC = () => {
  return (
    <group scale={0.62}>
      {/* Sleek forward pod */}
      <mesh position={[0, 0, -1.1]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.38, 1.8, 6, 10]} />
        <meshStandardMaterial color="#f6f8fa" flatShading roughness={0.4} />
      </mesh>

      {/* Long tapered tail boom */}
      <mesh position={[0, 0.04, 1.8]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.34, 0.11, 3.8, 8]} />
        <meshStandardMaterial color="#f6f8fa" flatShading roughness={0.4} />
      </mesh>

      {/* Bubble canopy */}
      <mesh position={[0, 0.22, -1.15]} scale={[0.85, 0.65, 1.65]}>
        <sphereGeometry args={[0.42, 10, 8]} />
        <meshStandardMaterial color="#32536b" roughness={0.12} metalness={0.45} />
      </mesh>

      {/* Long soaring wings with slight dihedral */}
      <mesh position={[-3.2, 0.2, -0.35]} rotation={[0, 0.04, 0.05]} castShadow>
        <boxGeometry args={[6.5, 0.1, 0.85]} />
        <meshStandardMaterial color="#f6f8fa" flatShading roughness={0.4} />
      </mesh>
      <mesh position={[3.2, 0.2, -0.35]} rotation={[0, -0.04, -0.05]} castShadow>
        <boxGeometry args={[6.5, 0.1, 0.85]} />
        <meshStandardMaterial color="#f6f8fa" flatShading roughness={0.4} />
      </mesh>

      {/* Sky-blue winglets */}
      <mesh position={[-6.42, 0.56, -0.22]} rotation={[0, 0, 0.35]}>
        <boxGeometry args={[0.08, 0.65, 0.45]} />
        <meshStandardMaterial color="#4b94c4" flatShading roughness={0.45} />
      </mesh>
      <mesh position={[6.42, 0.56, -0.22]} rotation={[0, 0, -0.35]}>
        <boxGeometry args={[0.08, 0.65, 0.45]} />
        <meshStandardMaterial color="#4b94c4" flatShading roughness={0.45} />
      </mesh>

      {/* Vertical fin */}
      <mesh position={[0, 0.62, 3.45]} rotation={[-0.22, 0, 0]} castShadow>
        <boxGeometry args={[0.1, 1.2, 0.7]} />
        <meshStandardMaterial color="#4b94c4" flatShading roughness={0.45} />
      </mesh>

      {/* T-tail horizontal stabilizer */}
      <mesh position={[0, 1.18, 3.6]} castShadow>
        <boxGeometry args={[2.3, 0.08, 0.48]} />
        <meshStandardMaterial color="#f6f8fa" flatShading roughness={0.4} />
      </mesh>
    </group>
  );
};

/**
 * Crisp folded origami Paper Plane with subtle warm cream shading.
 */
const PaperPlaneModel: React.FC = () => {
  const { wingGeo, keelGeo } = useMemo(() => {
    // Two folded upper wings forming a classic dart
    const wingPos = new Float32Array([
      // Left wing
      0, 0.08, -2.6,
      -2.3, 0.25, 1.7,
      -0.18, 0.06, 1.6,
      // Right wing
      0, 0.08, -2.6,
      0.18, 0.06, 1.6,
      2.3, 0.25, 1.7,
      // Left inner fold
      0, 0.08, -2.6,
      -0.18, 0.06, 1.6,
      0, -0.52, 1.5,
      // Right inner fold
      0, 0.08, -2.6,
      0, -0.52, 1.5,
      0.18, 0.06, 1.6,
    ]);
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(wingPos, 3));
    wGeo.computeVertexNormals();

    // Accent strip on wings
    const kPos = new Float32Array([
      0, 0.09, -2.55,
      -0.55, 0.14, 1.62,
      -0.25, 0.1, 1.62,

      0, 0.09, -2.55,
      0.25, 0.1, 1.62,
      0.55, 0.14, 1.62,
    ]);
    const kGeo = new THREE.BufferGeometry();
    kGeo.setAttribute('position', new THREE.BufferAttribute(kPos, 3));
    kGeo.computeVertexNormals();

    return { wingGeo: wGeo, keelGeo: kGeo };
  }, []);

  return (
    <group scale={0.78}>
      <mesh geometry={wingGeo} castShadow>
        <meshStandardMaterial
          color="#fbf7ee"
          roughness={0.85}
          flatShading
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={keelGeo}>
        <meshStandardMaterial
          color="#e08963"
          roughness={0.8}
          flatShading
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};

/**
 * Lightweight wingtip condensation trails for a graceful sense of motion.
 */
const TRAIL_POINTS = 34;

const WingtipTrails: React.FC<{ aircraft: AircraftId }> = ({ aircraft }) => {
  const leftLineRef = useRef<THREE.Line>(null);
  const rightLineRef = useRef<THREE.Line>(null);

  const offsets = useMemo(() => {
    if (aircraft === 'glider') return [new THREE.Vector3(-3.95, 0.34, -0.15), new THREE.Vector3(3.95, 0.34, -0.15)];
    if (aircraft === 'paper') return [new THREE.Vector3(-1.75, 0.18, 1.3), new THREE.Vector3(1.75, 0.18, 1.3)];
    return [new THREE.Vector3(-2.65, 0.42, -0.2), new THREE.Vector3(2.65, 0.42, -0.2)];
  }, [aircraft]);

  const { leftGeo, rightGeo, leftArr, rightArr, leftLine, rightLine } = useMemo(() => {
    const lArr = new Float32Array(TRAIL_POINTS * 3);
    const rArr = new Float32Array(TRAIL_POINTS * 3);
    const lGeo = new THREE.BufferGeometry();
    const rGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.BufferAttribute(lArr, 3));
    rGeo.setAttribute('position', new THREE.BufferAttribute(rArr, 3));

    const mat = new THREE.LineBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    return {
      leftGeo: lGeo,
      rightGeo: rGeo,
      leftArr: lArr,
      rightArr: rArr,
      leftLine: new THREE.Line(lGeo, mat),
      rightLine: new THREE.Line(rGeo, mat),
    };
  }, []);

  const initializedRef = useRef(false);
  const tmpL = useMemo(() => new THREE.Vector3(), []);
  const tmpR = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    tmpL.copy(offsets[0]).applyQuaternion(flightTelemetry.quaternion).add(flightTelemetry.position);
    tmpR.copy(offsets[1]).applyQuaternion(flightTelemetry.quaternion).add(flightTelemetry.position);

    if (!initializedRef.current) {
      for (let i = 0; i < TRAIL_POINTS; i++) {
        leftArr[i * 3] = tmpL.x;
        leftArr[i * 3 + 1] = tmpL.y;
        leftArr[i * 3 + 2] = tmpL.z;
        rightArr[i * 3] = tmpR.x;
        rightArr[i * 3 + 1] = tmpR.y;
        rightArr[i * 3 + 2] = tmpR.z;
      }
      initializedRef.current = true;
    } else {
      // Shift trail points backward
      for (let i = TRAIL_POINTS - 1; i > 0; i--) {
        leftArr[i * 3] = leftArr[(i - 1) * 3];
        leftArr[i * 3 + 1] = leftArr[(i - 1) * 3 + 1];
        leftArr[i * 3 + 2] = leftArr[(i - 1) * 3 + 2];
        rightArr[i * 3] = rightArr[(i - 1) * 3];
        rightArr[i * 3 + 1] = rightArr[(i - 1) * 3 + 1];
        rightArr[i * 3 + 2] = rightArr[(i - 1) * 3 + 2];
      }
      leftArr[0] = tmpL.x;
      leftArr[1] = tmpL.y;
      leftArr[2] = tmpL.z;
      rightArr[0] = tmpR.x;
      rightArr[1] = tmpR.y;
      rightArr[2] = tmpR.z;
    }

    (leftGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (rightGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    leftGeo.computeBoundingSphere();
    rightGeo.computeBoundingSphere();

    // Brighten wingtip trails into golden-white vapor during sky-ring boost
    const mat = leftLine.material as THREE.LineBasicMaterial;
    const boost = flightTelemetry.boostStrength;
    mat.opacity = 0.28 + boost * 0.55;
    mat.color.setRGB(1, 1 - boost * 0.08, 1 - boost * 0.32);
  });

  return (
    <>
      <primitive ref={leftLineRef} object={leftLine} frustumCulled={false} />
      <primitive ref={rightLineRef} object={rightLine} frustumCulled={false} />
    </>
  );
};

export const AircraftVisual: React.FC<{
  aircraft: AircraftId;
  visible: boolean;
}> = ({ aircraft, visible }) => {
  return (
    <>
      <group visible={visible}>
        {aircraft === 'prop' && <PropPlaneModel />}
        {aircraft === 'glider' && <GliderModel />}
        {aircraft === 'paper' && <PaperPlaneModel />}
      </group>
      <WingtipTrails aircraft={aircraft} />
    </>
  );
};
