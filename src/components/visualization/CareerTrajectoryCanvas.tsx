import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  ImpactGraph,
  ImpactGraphNode,
  ImpactNodeCategory,
} from "./CareerAnalyticsTypes";

interface HoverPayload {
  node: ImpactGraphNode;
  x: number;
  y: number;
}

interface CareerTrajectoryCanvasProps {
  graph: ImpactGraph;
  selectedNodeId: string | null;
  onHoverNode: (payload: HoverPayload | null) => void;
  onSelectNode: (nodeId: string) => void;
  onWebGLUnsupported?: () => void;
}

interface NodeMeshRecord {
  node: ImpactGraphNode;
  meshGroup: THREE.Group;
  primaryMat: THREE.MeshStandardMaterial;
  accentRingMat?: THREE.MeshBasicMaterial;
  stemMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  basePos: THREE.Vector3;
}

const CATEGORY_COLORS: Record<ImpactNodeCategory, number> = {
  activity: 0x34d399, // Emerald primary
  roadmap_impact: 0x818cf8, // Restrained indigo
  skill_impact: 0x60a5fa, // Muted sky blue
  career_impact: 0x10b981, // Deep emerald
  evidence: 0xa7f3d0, // Soft mint
};

export default function CareerTrajectoryCanvas({
  graph,
  selectedNodeId,
  onHoverNode,
  onSelectNode,
  onWebGLUnsupported,
}: CareerTrajectoryCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef<string | null>(selectedNodeId);
  const hoveredIdRef = useRef<string | null>(null);
  const onHoverRef = useRef(onHoverNode);
  const onSelectRef = useRef(onSelectNode);
  const triggerSelectionTransitionRef = useRef<() => void>(() => {});

  selectedIdRef.current = selectedNodeId;
  onHoverRef.current = onHoverNode;
  onSelectRef.current = onSelectNode;

  useEffect(() => {
    triggerSelectionTransitionRef.current();
  }, [selectedNodeId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
      });
    } catch {
      onWebGLUnsupported?.();
      return;
    }

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 260);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const defaultCamPos = new THREE.Vector3(0.3, 3.45, 6.15);
    const defaultLookAt = new THREE.Vector3(0, 1.35, 0);
    const currentLookAt = defaultLookAt.clone();
    const targetCamPos = defaultCamPos.clone();
    const targetLookAt = defaultLookAt.clone();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.copy(defaultCamPos);
    camera.lookAt(currentLookAt);

    // Calm studio lighting rig (warm/emerald key + cool hemisphere fill + rim)
    scene.add(new THREE.HemisphereLight(0xd1fae5, 0x0f172a, 0.85));
    const keyLight = new THREE.DirectionalLight(0xe6fff5, 1.45);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x818cf8, 0.9);
    rimLight.position.set(-5, 4, -4);
    scene.add(rimLight);

    const disposables: { dispose: () => void }[] = [];

    // Subtle dark obsidian analytical floor grid
    const grid = new THREE.GridHelper(7.2, 10, 0x2a2a34, 0x16161c);
    grid.position.y = 0;
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMaterials.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.48;
      disposables.push(m);
    });
    disposables.push(grid.geometry);
    scene.add(grid);

    // Shared geometries
    const activitySphereGeo = new THREE.SphereGeometry(0.21, 24, 24);
    const activityOrbitGeo = new THREE.TorusGeometry(0.3, 0.011, 10, 36);
    const roadmapOctaGeo = new THREE.OctahedronGeometry(0.23, 0);
    const skillCylGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.28, 20);
    const satelliteSphereGeo = new THREE.SphereGeometry(0.125, 20, 20);
    const hitGeo = new THREE.SphereGeometry(0.36, 12, 12);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const floorRingGeo = new THREE.RingGeometry(0.1, 0.155, 24);
    const haloGeo = new THREE.RingGeometry(0.28, 0.33, 32);
    const satHaloGeo = new THREE.RingGeometry(0.18, 0.22, 24);

    disposables.push(
      activitySphereGeo,
      activityOrbitGeo,
      roadmapOctaGeo,
      skillCylGeo,
      satelliteSphereGeo,
      hitGeo,
      hitMat,
      floorRingGeo,
      haloGeo,
      satHaloGeo
    );

    const records: NodeMeshRecord[] = [];
    const hitMeshes: THREE.Mesh[] = [];
    const posById = new Map<string, THREE.Vector3>();

    graph.nodes.forEach((node) => {
      const [x, y, z] = node.position;
      const basePos = new THREE.Vector3(x, y, z);
      posById.set(node.id, basePos);

      const hex = CATEGORY_COLORS[node.category] ?? 0x34d399;
      const isContrib = node.isContribution;

      // Grounding vertical stem
      const stemGeo = new THREE.CylinderGeometry(0.014, 0.014, y, 8);
      const stemMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: isContrib ? 0.38 : 0.22,
      });
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(x, y / 2, z);
      disposables.push(stemGeo, stemMat);
      scene.add(stem);

      // Floor anchor ring
      const ringMat = new THREE.MeshBasicMaterial({
        color: hex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isContrib ? 0.42 : 0.24,
      });
      const floorRing = new THREE.Mesh(floorRingGeo, ringMat);
      floorRing.rotation.x = -Math.PI / 2;
      floorRing.position.set(x, 0.015, z);
      disposables.push(ringMat);
      scene.add(floorRing);

      // Node primary mesh group (distinct geometry per semantic role)
      const meshGroup = new THREE.Group();
      meshGroup.position.copy(basePos);

      const primaryMat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: isContrib ? 0.28 : 0.16,
        roughness: isContrib ? 0.24 : 0.32,
        metalness: isContrib ? 0.42 : 0.28,
        transparent: true,
        opacity: 0.96,
      });
      disposables.push(primaryMat);

      let accentRingMat: THREE.MeshBasicMaterial | undefined;

      if (!isContrib) {
        const satMesh = new THREE.Mesh(satelliteSphereGeo, primaryMat);
        meshGroup.add(satMesh);
      } else if (node.category === "roadmap_impact") {
        const oct = new THREE.Mesh(roadmapOctaGeo, primaryMat);
        oct.rotation.y = Math.PI / 4;
        meshGroup.add(oct);

        accentRingMat = new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.4,
        });
        const orbit = new THREE.Mesh(activityOrbitGeo, accentRingMat);
        orbit.rotation.x = Math.PI / 2.3;
        disposables.push(accentRingMat);
        meshGroup.add(orbit);
      } else if (node.category === "skill_impact") {
        const cyl = new THREE.Mesh(skillCylGeo, primaryMat);
        meshGroup.add(cyl);

        accentRingMat = new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.35,
        });
        const orbit = new THREE.Mesh(activityOrbitGeo, accentRingMat);
        orbit.rotation.x = Math.PI / 2;
        disposables.push(accentRingMat);
        meshGroup.add(orbit);
      } else {
        const sph = new THREE.Mesh(activitySphereGeo, primaryMat);
        meshGroup.add(sph);

        accentRingMat = new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.38,
        });
        const orbit = new THREE.Mesh(activityOrbitGeo, accentRingMat);
        orbit.rotation.x = Math.PI / 2.6;
        orbit.rotation.y = Math.PI / 8;
        disposables.push(accentRingMat);
        meshGroup.add(orbit);
      }

      scene.add(meshGroup);

      // Selection / hover halo
      const haloMat = new THREE.MeshBasicMaterial({
        color: hex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      });
      const halo = new THREE.Mesh(isContrib ? haloGeo : satHaloGeo, haloMat);
      halo.position.copy(basePos);
      disposables.push(haloMat);
      scene.add(halo);

      // Forgiving invisible hit sphere
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.copy(basePos);
      hitMesh.userData = { nodeId: node.id };
      scene.add(hitMesh);
      hitMeshes.push(hitMesh);

      records.push({
        node,
        meshGroup,
        primaryMat,
        accentRingMat,
        stemMat,
        ringMat,
        halo,
        haloMat,
        basePos,
      });
    });

    // Connection edges
    graph.edges.forEach((edge) => {
      const from = posById.get(edge.fromId);
      const to = posById.get(edge.toId);
      if (!from || !to) return;

      const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
      mid.y += edge.kind === "contribution_link" ? 0.22 : 0.14;
      const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
      const edgeGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(24));
      const edgeMat = new THREE.LineBasicMaterial({
        color: edge.kind === "contribution_link" ? 0x34d399 : 0x818cf8,
        transparent: true,
        opacity: edge.kind === "contribution_link" ? 0.38 : 0.26,
      });
      disposables.push(edgeGeo, edgeMat);
      scene.add(new THREE.Line(edgeGeo, edgeMat));
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let rafId: number | null = null;
    let isAnimating = false;

    const applyVisualFrame = (instant: boolean): boolean => {
      const selId = selectedIdRef.current;
      const hovId = hoveredIdRef.current;
      const factor = instant || prefersReducedMotion ? 1 : 0.14;
      let maxDelta = 0;

      // Camera eases ONLY on explicit click-selection (never on hover!)
      const selectedRec = selId ? records.find((r) => r.node.id === selId) : undefined;
      if (selectedRec) {
        targetCamPos.set(
          defaultCamPos.x + selectedRec.basePos.x * 0.22,
          defaultCamPos.y - 0.12,
          defaultCamPos.z - 0.35 + selectedRec.basePos.z * 0.14
        );
        targetLookAt.set(
          selectedRec.basePos.x * 0.32,
          Math.max(1.05, selectedRec.basePos.y * 0.78),
          selectedRec.basePos.z * 0.22
        );
      } else {
        targetCamPos.copy(defaultCamPos);
        targetLookAt.copy(defaultLookAt);
      }

      const camDist = camera.position.distanceTo(targetCamPos);
      const lookDist = currentLookAt.distanceTo(targetLookAt);
      maxDelta = Math.max(maxDelta, camDist, lookDist);

      camera.position.lerp(targetCamPos, factor);
      currentLookAt.lerp(targetLookAt, factor);
      camera.lookAt(currentLookAt);

      records.forEach((rec) => {
        const isSelected = rec.node.id === selId;
        const isHovered = rec.node.id === hovId;
        const isSiblingContrib =
          Boolean(selId) && rec.node.isContribution && !isSelected && !isHovered;
        const isDimmedSat = Boolean(selId) && !rec.node.isContribution && !isSelected && !isHovered;

        const targetScale = isSelected
          ? 1.24
          : isHovered
          ? 1.14
          : isDimmedSat
          ? 0.88
          : 1;
        const targetOpacity = isSiblingContrib ? 0.62 : isDimmedSat ? 0.42 : 0.96;
        const targetEmissive = isSelected
          ? 0.52
          : isHovered
          ? 0.38
          : isSiblingContrib || isDimmedSat
          ? 0.12
          : rec.node.isContribution
          ? 0.26
          : 0.16;
        const targetStemOpacity = isSelected
          ? 0.68
          : isHovered
          ? 0.5
          : isDimmedSat
          ? 0.14
          : 0.32;
        const targetHaloOpacity = isSelected ? 0.85 : isHovered ? 0.45 : 0;

        maxDelta = Math.max(
          maxDelta,
          Math.abs(rec.meshGroup.scale.x - targetScale),
          Math.abs(rec.primaryMat.opacity - targetOpacity),
          Math.abs(rec.haloMat.opacity - targetHaloOpacity)
        );

        const nextScale = THREE.MathUtils.lerp(rec.meshGroup.scale.x, targetScale, factor);
        rec.meshGroup.scale.setScalar(nextScale);
        rec.primaryMat.opacity = THREE.MathUtils.lerp(
          rec.primaryMat.opacity,
          targetOpacity,
          factor
        );
        rec.primaryMat.emissiveIntensity = THREE.MathUtils.lerp(
          rec.primaryMat.emissiveIntensity,
          targetEmissive,
          factor
        );
        if (rec.accentRingMat) {
          rec.accentRingMat.opacity = isSelected ? 0.72 : isHovered ? 0.55 : 0.36;
        }
        rec.stemMat.opacity = THREE.MathUtils.lerp(rec.stemMat.opacity, targetStemOpacity, factor);
        rec.ringMat.opacity = THREE.MathUtils.lerp(rec.ringMat.opacity, targetStemOpacity, factor);
        rec.haloMat.opacity = THREE.MathUtils.lerp(rec.haloMat.opacity, targetHaloOpacity, factor);
        rec.halo.scale.setScalar(isSelected ? 1.16 : 1);
        rec.halo.lookAt(camera.position);
      });

      renderer.render(scene, camera);
      return !instant && !prefersReducedMotion && maxDelta > 0.002;
    };

    const runEasedTransition = () => {
      if (isAnimating) return;
      isAnimating = true;
      const tick = () => {
        const keepGoing = applyVisualFrame(false);
        if (keepGoing) {
          rafId = requestAnimationFrame(tick);
        } else {
          isAnimating = false;
          rafId = null;
        }
      };
      rafId = requestAnimationFrame(tick);
    };

    triggerSelectionTransitionRef.current = runEasedTransition;

    // Initial calm static draw
    applyVisualFrame(true);

    const getHitNode = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const intersects = raycaster.intersectObjects(hitMeshes, false);
      if (intersects.length === 0) return null;
      const nodeId = intersects[0].object.userData?.nodeId as string | undefined;
      const found = records.find((r) => r.node.id === nodeId);
      if (!found) return null;
      return {
        node: found.node,
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const hit = getHitNode(e.clientX, e.clientY);
      const nextHoveredId = hit?.node.id ?? null;
      renderer.domElement.style.cursor = hit ? "pointer" : "default";

      if (hit) {
        onHoverRef.current({ node: hit.node, x: hit.x, y: hit.y });
      } else if (hoveredIdRef.current !== null) {
        onHoverRef.current(null);
      }

      // Single static redraw ONLY when hovered node ID changes (zero camera movement)
      if (nextHoveredId !== hoveredIdRef.current) {
        hoveredIdRef.current = nextHoveredId;
        applyVisualFrame(true);
      }
    };

    const handlePointerLeave = () => {
      renderer.domElement.style.cursor = "default";
      if (hoveredIdRef.current !== null) {
        hoveredIdRef.current = null;
        onHoverRef.current(null);
        applyVisualFrame(true);
      }
    };

    const handleClick = (e: MouseEvent) => {
      const hit = getHitNode(e.clientX, e.clientY);
      if (hit) {
        onSelectRef.current(hit.node.id);
      }
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerleave", handlePointerLeave);
    renderer.domElement.addEventListener("click", handleClick);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.max(Math.floor(entry.contentRect.width), 280);
      const nextH = Math.max(Math.floor(entry.contentRect.height), 240);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
      applyVisualFrame(true);
    });
    resizeObserver.observe(container);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerleave", handlePointerLeave);
      renderer.domElement.removeEventListener("click", handleClick);

      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [graph, onWebGLUnsupported]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[270px] sm:h-[310px] relative select-none"
      aria-label="Interactive 3D daily career contributions"
    />
  );
}
