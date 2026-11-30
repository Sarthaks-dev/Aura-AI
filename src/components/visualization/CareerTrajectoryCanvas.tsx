import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  CONTRIBUTION_DAYS_PER_WEEK,
  CONTRIBUTION_WEEKS,
  ContributionCellData,
  ContributionFieldData,
} from "./CareerAnalyticsTypes";

export interface ZoomCommand {
  id: number;
  delta: number;
}

interface CareerTrajectoryCanvasProps {
  field: ContributionFieldData;
  selectedDateKey: string | null;
  onSelectDateKey: (dateKey: string) => void;
  onWebGLUnsupported?: () => void;
  resetViewNonce?: number;
  zoomCommand?: ZoomCommand | null;
}

// Reusable module-scope math temporaries (zero GC in render/hover loops)
const _prevCamPos = new THREE.Vector3();
const _prevTarget = new THREE.Vector3();
const _zoomDir = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _dummyObj = new THREE.Object3D();
const _colorTmp = new THREE.Color();

const CELL_STEP = 0.72;
const BASE_TILE_TOP_Y = 0.045;

// Restrained Obsidian palette: dark slate/indigo -> subdued teal -> controlled emerald
const INTENSITY_HEX: Record<1 | 2 | 3 | 4, number> = {
  1: 0x2c3750, // Low — muted slate-indigo
  2: 0x1a5b58, // Moderate — subdued teal
  3: 0x187d62, // High — controlled emerald
  4: 0x259976, // Peak — refined emerald-sage (never fluorescent)
};

function cellWorldPosition(weekIndex: number, dayIndex: number): [number, number] {
  const x = (weekIndex - (CONTRIBUTION_WEEKS - 1) / 2) * CELL_STEP;
  const z = (dayIndex - (CONTRIBUTION_DAYS_PER_WEEK - 1) / 2) * CELL_STEP;
  return [x, z];
}

function createRoundedSquareShape(halfSize: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const r = Math.min(radius, halfSize * 0.45);
  s.moveTo(-halfSize + r, -halfSize);
  s.lineTo(halfSize - r, -halfSize);
  s.quadraticCurveTo(halfSize, -halfSize, halfSize, -halfSize + r);
  s.lineTo(halfSize, halfSize - r);
  s.quadraticCurveTo(halfSize, halfSize, halfSize - r, halfSize);
  s.lineTo(-halfSize + r, halfSize);
  s.quadraticCurveTo(-halfSize, halfSize, -halfSize, halfSize - r);
  s.lineTo(-halfSize, -halfSize + r);
  s.quadraticCurveTo(-halfSize, -halfSize, -halfSize + r, -halfSize);
  return s;
}

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    if (!debugInfo) return false;
    const rendererName = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || "");
    return /SwiftShader|llvmpipe|softpipe|Software Rasterizer/i.test(rendererName);
  } catch {
    return false;
  }
}

export default function CareerTrajectoryCanvas({
  field,
  selectedDateKey,
  onSelectDateKey,
  onWebGLUnsupported,
  resetViewNonce = 0,
  zoomCommand = null,
}: CareerTrajectoryCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipDateRef = useRef<HTMLDivElement | null>(null);
  const tooltipCountRef = useRef<HTMLDivElement | null>(null);
  const tooltipTypesRef = useRef<HTMLDivElement | null>(null);

  const selectedDateKeyRef = useRef<string | null>(selectedDateKey);
  const onSelectRef = useRef(onSelectDateKey);
  const onWebGLUnsupportedRef = useRef(onWebGLUnsupported);

  const updateSelectionRef = useRef<(shouldGlideCamera: boolean) => void>(() => {});
  const resetViewRef = useRef<() => void>(() => {});
  const zoomRef = useRef<(delta: number) => void>(() => {});

  selectedDateKeyRef.current = selectedDateKey;
  onSelectRef.current = onSelectDateKey;
  onWebGLUnsupportedRef.current = onWebGLUnsupported;

  const fieldSignature = useMemo(() => {
    return field.cells
      .map((c) => `${c.dateKey}:${c.count}:${c.intensityLevel}:${c.normalizedHeight}`)
      .join("|");
  }, [field.cells]);

  const fieldCellsRef = useRef<ContributionCellData[]>(field.cells);
  fieldCellsRef.current = field.cells;

  useEffect(() => {
    updateSelectionRef.current(true);
  }, [selectedDateKey]);

  useEffect(() => {
    if (resetViewNonce > 0) {
      resetViewRef.current();
    }
  }, [resetViewNonce]);

  useEffect(() => {
    if (zoomCommand && zoomCommand.id > 0) {
      zoomRef.current(zoomCommand.delta);
    }
  }, [zoomCommand]);

  useEffect(() => {
    const container = containerRef.current;
    const canvasMount = canvasMountRef.current;
    if (!container || !canvasMount) return;

    const cells = fieldCellsRef.current;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      onWebGLUnsupportedRef.current?.();
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(renderer.getContext());
    let containerRect = container.getBoundingClientRect();
    const width = Math.max(Math.floor(containerRect.width), 280);
    const height = Math.max(Math.floor(containerRect.height), 280);

    // Cap DPR at 1.5 (1.0 on software WebGL) to keep hover/orbit silky smooth
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.style.opacity = "0";
    renderer.domElement.style.transition = prefersReducedMotion
      ? "none"
      : "opacity 260ms cubic-bezier(0.22, 1, 0.36, 1)";
    canvasMount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.05);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const defaultCamPos = new THREE.Vector3(3.15, 5.45, 7.65);
    const defaultLookAt = new THREE.Vector3(0.25, 0.48, 0.15);
    const targetCamPos = defaultCamPos.clone();
    const targetLookAt = defaultLookAt.clone();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultLookAt);
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.minDistance = 4.0;
    controls.maxDistance = 18.0;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.enableDamping = !isSoftwareGl && !prefersReducedMotion;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.65;
    controls.update();

    // Restrained studio lighting rig (depth without neon glare)
    scene.add(new THREE.HemisphereLight(0x9fb3c8, 0x07090e, 0.56));
    const keyLight = new THREE.DirectionalLight(0xdcece7, 0.96);
    keyLight.position.set(5.5, 9.0, 6.0);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x6366f1, 0.52);
    rimLight.position.set(-6.0, 5.0, -5.0);
    scene.add(rimLight);

    const disposables: { dispose: () => void }[] = [envRT];

    // Dark graphite plinth & subdued low-contrast floor grid
    const plinthGeo = new THREE.BoxGeometry(
      CONTRIBUTION_WEEKS * CELL_STEP + 0.55,
      0.08,
      CONTRIBUTION_DAYS_PER_WEEK * CELL_STEP + 0.55
    );
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x090c11,
      roughness: 0.88,
      metalness: 0.14,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(0, -0.04, 0);
    disposables.push(plinthGeo, plinthMat);
    scene.add(plinth);

    const gridWidth = CONTRIBUTION_WEEKS * CELL_STEP + 0.35;
    const gridDepth = CONTRIBUTION_DAYS_PER_WEEK * CELL_STEP + 0.35;
    const gridHelper = new THREE.GridHelper(
      Math.max(gridWidth, gridDepth),
      14,
      0x1d2533,
      0x10151d
    );
    gridHelper.position.y = 0.002;
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.42;
      disposables.push(m);
    });
    disposables.push(gridHelper.geometry);
    scene.add(gridHelper);

    // 1. Base Tiles InstancedMesh (all 84 days)
    const tileShape = createRoundedSquareShape(0.285, 0.05);
    const tileGeo = new THREE.ExtrudeGeometry(tileShape, {
      depth: BASE_TILE_TOP_Y,
      bevelEnabled: false,
      curveSegments: 3,
    });
    tileGeo.rotateX(-Math.PI / 2);

    const tileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.18,
    });

    const baseTilesMesh = new THREE.InstancedMesh(tileGeo, tileMat, cells.length);
    baseTilesMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    // Low-poly 12-triangle proxy boxes per day strictly for fast O(1)-style raycasting
    const hitBoxGeo = new THREE.BoxGeometry(0.6, 1, 0.6);
    hitBoxGeo.translate(0, 0.5, 0);
    const hitBoxMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      transparent: true,
      opacity: 0,
    });
    const hitProxyMesh = new THREE.InstancedMesh(hitBoxGeo, hitBoxMat, cells.length);
    hitProxyMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    cells.forEach((cell, idx) => {
      const [x, z] = cellWorldPosition(cell.weekIndex, cell.dayIndex);
      _dummyObj.position.set(x, 0, z);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      baseTilesMesh.setMatrixAt(idx, _dummyObj.matrix);

      // Raycast hit proxy spans base tile + full active column height
      const proxyH = cell.count > 0 && !cell.isFuture ? BASE_TILE_TOP_Y + cell.normalizedHeight + 0.04 : BASE_TILE_TOP_Y;
      _dummyObj.position.set(x, 0, z);
      _dummyObj.scale.set(1, proxyH, 1);
      _dummyObj.updateMatrix();
      hitProxyMesh.setMatrixAt(idx, _dummyObj.matrix);

      if (cell.isFuture) {
        _colorTmp.setHex(0x0a0d13);
      } else if (cell.count === 0) {
        _colorTmp.setHex(0x131924);
      } else {
        _colorTmp.setHex(0x152524);
      }
      baseTilesMesh.setColorAt(idx, _colorTmp);
    });
    baseTilesMesh.instanceMatrix.needsUpdate = true;
    hitProxyMesh.instanceMatrix.needsUpdate = true;
    if (baseTilesMesh.instanceColor) baseTilesMesh.instanceColor.needsUpdate = true;
    disposables.push(tileGeo, tileMat, hitBoxGeo, hitBoxMat);
    scene.add(baseTilesMesh);
    scene.add(hitProxyMesh);

    // 2. Contribution Columns + Machined Bevel Caps (active days only)
    const activeEntries: { cell: ContributionCellData; instanceIdx: number; x: number; z: number }[] =
      [];
    const instanceByDateKey = new Map<string, number>();

    cells.forEach((cell) => {
      if (cell.count > 0 && !cell.isFuture) {
        const [x, z] = cellWorldPosition(cell.weekIndex, cell.dayIndex);
        const instanceIdx = activeEntries.length;
        activeEntries.push({ cell, instanceIdx, x, z });
        instanceByDateKey.set(cell.dateKey, instanceIdx);
      }
    });

    let columnsMesh: THREE.InstancedMesh | null = null;
    let capsMesh: THREE.InstancedMesh | null = null;
    const currentHeights = new Float32Array(activeEntries.length);

    const applyColumnColors = (selectedKey: string | null) => {
      if (!columnsMesh || !capsMesh) return;
      for (let i = 0; i < activeEntries.length; i++) {
        const { cell } = activeEntries[i];
        const isSelected = selectedKey === cell.dateKey;
        const baseHex = INTENSITY_HEX[cell.intensityLevel === 0 ? 1 : cell.intensityLevel];

        if (isSelected) {
          // Subtle mint/emerald highlight strictly for the selected column
          _colorTmp.setHex(0x3ba884);
        } else {
          _colorTmp.setHex(baseHex);
        }
        columnsMesh.setColorAt(i, _colorTmp);

        // Restrained bevel cap tint (+0.05 lightness, zero fluorescent white/neon)
        _colorTmp.offsetHSL(0, 0, isSelected ? 0.08 : 0.05);
        capsMesh.setColorAt(i, _colorTmp);
      }
      if (columnsMesh.instanceColor) columnsMesh.instanceColor.needsUpdate = true;
      if (capsMesh.instanceColor) capsMesh.instanceColor.needsUpdate = true;
    };

    if (activeEntries.length > 0) {
      const colShape = createRoundedSquareShape(0.22, 0.045);
      const colGeo = new THREE.ExtrudeGeometry(colShape, {
        depth: 0.96,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.016,
        bevelSegments: 1,
        curveSegments: 3,
      });
      colGeo.translate(0, 0, 0.018);
      colGeo.rotateX(-Math.PI / 2);

      const colMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.44,
        metalness: 0.24,
        emissive: 0x04120f,
        emissiveIntensity: 0.16,
      });

      const capShape = createRoundedSquareShape(0.208, 0.04);
      const capGeo = new THREE.ExtrudeGeometry(capShape, {
        depth: 0.028,
        bevelEnabled: true,
        bevelThickness: 0.007,
        bevelSize: 0.007,
        bevelSegments: 1,
        curveSegments: 3,
      });
      capGeo.translate(0, 0, 0.007);
      capGeo.rotateX(-Math.PI / 2);

      const capMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.28,
        metalness: 0.42,
        emissive: 0x051c17,
        emissiveIntensity: 0.1,
      });

      columnsMesh = new THREE.InstancedMesh(colGeo, colMat, activeEntries.length);
      capsMesh = new THREE.InstancedMesh(capGeo, capMat, activeEntries.length);
      columnsMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      capsMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

      activeEntries.forEach(({ cell, instanceIdx, x, z }) => {
        const targetH = cell.normalizedHeight;
        currentHeights[instanceIdx] = targetH;

        _dummyObj.position.set(x, BASE_TILE_TOP_Y, z);
        _dummyObj.scale.set(1, targetH, 1);
        _dummyObj.updateMatrix();
        columnsMesh!.setMatrixAt(instanceIdx, _dummyObj.matrix);

        _dummyObj.position.set(x, BASE_TILE_TOP_Y + targetH, z);
        _dummyObj.scale.set(1, 1, 1);
        _dummyObj.updateMatrix();
        capsMesh!.setMatrixAt(instanceIdx, _dummyObj.matrix);
      });

      columnsMesh.instanceMatrix.needsUpdate = true;
      capsMesh.instanceMatrix.needsUpdate = true;
      applyColumnColors(selectedDateKeyRef.current);

      disposables.push(colGeo, colMat, capGeo, capMat);
      scene.add(columnsMesh);
      scene.add(capsMesh);
    }

    // 3. Selected Day Accent Ring & Cap Frame (controlled soft mint, non-fluorescent)
    const selectFloorGeo = new THREE.RingGeometry(0.315, 0.355, 4);
    selectFloorGeo.rotateZ(Math.PI / 4);
    selectFloorGeo.rotateX(-Math.PI / 2);
    const selectFloorMat = new THREE.MeshBasicMaterial({
      color: 0x4cc397,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    });
    const selectFloorRing = new THREE.Mesh(selectFloorGeo, selectFloorMat);
    selectFloorRing.visible = false;

    const selectCrownGeo = new THREE.BoxGeometry(0.47, 0.022, 0.47);
    const selectCrownEdges = new THREE.EdgesGeometry(selectCrownGeo);
    const selectCrownMat = new THREE.LineBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.85,
    });
    const selectCrown = new THREE.LineSegments(selectCrownEdges, selectCrownMat);
    selectCrown.visible = false;

    disposables.push(
      selectFloorGeo,
      selectFloorMat,
      selectCrownGeo,
      selectCrownEdges,
      selectCrownMat
    );
    scene.add(selectFloorRing);
    scene.add(selectCrown);

    // 4. Lightweight Hover Highlight Frame (100% inside Three.js — zero React state updates)
    const hoverFrameGeo = new THREE.BoxGeometry(0.57, 0.03, 0.57);
    const hoverFrameEdges = new THREE.EdgesGeometry(hoverFrameGeo);
    const hoverFrameMat = new THREE.LineBasicMaterial({
      color: 0x4ea88a,
      transparent: true,
      opacity: 0.72,
    });
    const hoverFrame = new THREE.LineSegments(hoverFrameEdges, hoverFrameMat);
    hoverFrame.visible = false;
    disposables.push(hoverFrameGeo, hoverFrameEdges, hoverFrameMat);
    scene.add(hoverFrame);

    const raycaster = new THREE.Raycaster();
    let rafId: number | null = null;
    let hoverRafId: number | null = null;
    let cameraGlideActive = false;
    let isOrbitDragging = false;
    let pointerDownPos: { x: number; y: number } | null = null;
    let hoveredCellIdx: number | null = null;
    let lastCursor: string = "grab";
    let lastTooltipX = -9999;
    let lastTooltipY = -9999;
    let tooltipVisible = false;
    let firstFrameShown = false;
    const latestPointer = { clientX: 0, clientY: 0, active: false };

    const setCanvasCursor = (next: string) => {
      if (lastCursor !== next) {
        lastCursor = next;
        renderer.domElement.style.cursor = next;
      }
    };

    const updateSelectionVisuals = (shouldGlideCamera: boolean) => {
      const selKey = selectedDateKeyRef.current;
      const selCell = selKey ? cells.find((c) => c.dateKey === selKey) : undefined;
      applyColumnColors(selKey);

      if (selCell && !selCell.isFuture) {
        const [sx, sz] = cellWorldPosition(selCell.weekIndex, selCell.dayIndex);
        selectFloorRing.position.set(sx, BASE_TILE_TOP_Y + 0.006, sz);
        selectFloorRing.visible = true;

        const activeIdx = instanceByDateKey.get(selCell.dateKey);
        if (activeIdx !== undefined) {
          const h = currentHeights[activeIdx];
          selectCrown.position.set(sx, BASE_TILE_TOP_Y + h + 0.045, sz);
          selectCrown.visible = true;
        } else {
          selectCrown.visible = false;
        }

        const focusLookX = sx * 0.36;
        const focusLookZ = sz * 0.32;
        const focusCamX = defaultCamPos.x + sx * 0.26;
        const focusCamY = defaultCamPos.y - 0.12;
        const focusCamZ = defaultCamPos.z + sz * 0.18;

        if (shouldGlideCamera) {
          targetLookAt.set(focusLookX, 0.5, focusLookZ);
          targetCamPos.set(focusCamX, focusCamY, focusCamZ);
          if (prefersReducedMotion) {
            camera.position.copy(targetCamPos);
            controls.target.copy(targetLookAt);
            controls.update();
            cameraGlideActive = false;
          } else {
            cameraGlideActive = true;
          }
        } else {
          // On initial open, frame immediately at target position so camera never fights the panel glide
          camera.position.set(focusCamX, focusCamY, focusCamZ);
          controls.target.set(focusLookX, 0.5, focusLookZ);
          controls.update();
          cameraGlideActive = false;
        }
      } else {
        selectFloorRing.visible = false;
        selectCrown.visible = false;
        if (shouldGlideCamera) {
          targetCamPos.copy(defaultCamPos);
          targetLookAt.copy(defaultLookAt);
          cameraGlideActive = !prefersReducedMotion;
        } else {
          camera.position.copy(defaultCamPos);
          controls.target.copy(defaultLookAt);
          controls.update();
          cameraGlideActive = false;
        }
      }
    };

    const stepFrame = (instant: boolean): boolean => {
      const factor = instant || prefersReducedMotion ? 1 : 0.15;
      let needsAnotherFrame = false;

      if (cameraGlideActive) {
        const camDist = camera.position.distanceTo(targetCamPos);
        const lookDist = controls.target.distanceTo(targetLookAt);
        camera.position.lerp(targetCamPos, factor);
        controls.target.lerp(targetLookAt, factor);
        controls.update();

        if (!instant && !prefersReducedMotion && Math.max(camDist, lookDist) > 0.01) {
          needsAnotherFrame = true;
        } else {
          camera.position.copy(targetCamPos);
          controls.target.copy(targetLookAt);
          controls.update();
          cameraGlideActive = false;
        }
      } else if (controls.enableDamping) {
        _prevCamPos.copy(camera.position);
        _prevTarget.copy(controls.target);
        controls.update();
        const dampingDelta =
          _prevCamPos.distanceTo(camera.position) + _prevTarget.distanceTo(controls.target);
        if (!instant && dampingDelta > 0.0006) {
          needsAnotherFrame = true;
        }
      } else {
        controls.update();
      }

      renderer.render(scene, camera);
      if (!firstFrameShown) {
        firstFrameShown = true;
        renderer.domElement.style.opacity = "1";
      }
      return needsAnotherFrame;
    };

    const requestRender = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const keepGoing = stepFrame(false);
        if (keepGoing) {
          requestRender();
        }
      });
    };

    const hideHoverUI = () => {
      if (hoverFrame.visible) {
        hoverFrame.visible = false;
        requestRender();
      }
      hoveredCellIdx = null;
      if (tooltipVisible && tooltipRef.current) {
        tooltipVisible = false;
        tooltipRef.current.style.opacity = "0";
      }
    };

    // Fast raycast against low-poly 12-triangle box proxy instances
    const raycastCellAt = (clientX: number, clientY: number): {
      cell: ContributionCellData;
      localX: number;
      localY: number;
    } | null => {
      if (containerRect.width === 0 || containerRect.height === 0) return null;
      _pointer.x = ((clientX - containerRect.left) / containerRect.width) * 2 - 1;
      _pointer.y = -((clientY - containerRect.top) / containerRect.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);

      const hits = raycaster.intersectObject(hitProxyMesh, false);
      if (hits.length === 0 || hits[0].instanceId === undefined) return null;

      const cell = cells[hits[0].instanceId];
      if (!cell || cell.isFuture) return null;
      return {
        cell,
        localX: clientX - containerRect.left,
        localY: clientY - containerRect.top,
      };
    };

    const applyHoverFromPointer = () => {
      hoverRafId = null;
      if (isOrbitDragging || !latestPointer.active) return;

      const hit = raycastCellAt(latestPointer.clientX, latestPointer.clientY);
      if (!hit) {
        setCanvasCursor("grab");
        hideHoverUI();
        return;
      }

      const { cell, localX, localY } = hit;
      setCanvasCursor(cell.count > 0 ? "pointer" : "grab");

      if (tooltipRef.current) {
        const tx = Math.round(
          Math.min(Math.max(12, localX + 14), Math.max(12, containerRect.width - 224))
        );
        const ty = Math.round(
          Math.min(Math.max(12, localY - 14), Math.max(12, containerRect.height - 86))
        );
        if (Math.abs(tx - lastTooltipX) >= 1 || Math.abs(ty - lastTooltipY) >= 1) {
          lastTooltipX = tx;
          lastTooltipY = ty;
          tooltipRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
        }
        if (!tooltipVisible) {
          tooltipVisible = true;
          tooltipRef.current.style.opacity = "1";
        }
      }

      if (hoveredCellIdx !== cell.index) {
        hoveredCellIdx = cell.index;

        if (tooltipDateRef.current) {
          tooltipDateRef.current.textContent = `${cell.dateLabel} · ${cell.weekdayLabel}`;
        }
        if (tooltipCountRef.current) {
          tooltipCountRef.current.textContent =
            cell.count === 0
              ? "No recorded career activity"
              : `${cell.count} ${cell.count === 1 ? "contribution" : "contributions"}`;
        }
        if (tooltipTypesRef.current) {
          tooltipTypesRef.current.textContent = cell.typeSummary || "";
          tooltipTypesRef.current.style.display = cell.typeSummary ? "block" : "none";
        }

        const [hx, hz] = cellWorldPosition(cell.weekIndex, cell.dayIndex);
        const activeIdx = instanceByDateKey.get(cell.dateKey);
        const hY =
          activeIdx !== undefined
            ? BASE_TILE_TOP_Y + currentHeights[activeIdx] + 0.036
            : BASE_TILE_TOP_Y + 0.018;
        hoverFrame.position.set(hx, hY, hz);
        hoverFrame.visible = true;
        requestRender();
      }
    };

    const onControlsStart = () => {
      cameraGlideActive = false;
      isOrbitDragging = true;
      hideHoverUI();
      setCanvasCursor("grabbing");
    };

    const onControlsEnd = () => {
      isOrbitDragging = false;
      setCanvasCursor("grab");
    };

    const onControlsChange = () => {
      requestRender();
    };

    controls.addEventListener("start", onControlsStart);
    controls.addEventListener("end", onControlsEnd);
    controls.addEventListener("change", onControlsChange);

    updateSelectionRef.current = (shouldGlideCamera: boolean) => {
      updateSelectionVisuals(shouldGlideCamera);
      if (prefersReducedMotion) {
        stepFrame(true);
      } else {
        requestRender();
      }
    };

    resetViewRef.current = () => {
      targetCamPos.copy(defaultCamPos);
      targetLookAt.copy(defaultLookAt);
      if (prefersReducedMotion) {
        camera.position.copy(defaultCamPos);
        controls.target.copy(defaultLookAt);
        controls.update();
        stepFrame(true);
      } else {
        cameraGlideActive = true;
        requestRender();
      }
    };

    zoomRef.current = (delta: number) => {
      cameraGlideActive = false;
      _zoomDir.subVectors(camera.position, controls.target);
      const dist = _zoomDir.length();
      if (dist === 0) return;
      const nextDist = THREE.MathUtils.clamp(
        dist * (delta < 0 ? 0.82 : 1.22),
        controls.minDistance,
        controls.maxDistance
      );
      _zoomDir.normalize().multiplyScalar(nextDist);
      camera.position.copy(controls.target).add(_zoomDir);
      controls.update();
      requestRender();
    };

    // Initial calm frame (no competing camera glide while panel slides open)
    updateSelectionVisuals(false);
    stepFrame(true);

    const handlePointerDown = (e: PointerEvent) => {
      containerRect = container.getBoundingClientRect();
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerMove = (e: PointerEvent) => {
      latestPointer.clientX = e.clientX;
      latestPointer.clientY = e.clientY;
      latestPointer.active = true;
      if (isOrbitDragging) return;
      if (hoverRafId === null) {
        hoverRafId = requestAnimationFrame(applyHoverFromPointer);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const down = pointerDownPos;
      pointerDownPos = null;
      if (!down) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 6) return;

      const hit = raycastCellAt(e.clientX, e.clientY);
      if (hit && hit.cell.count > 0) {
        onSelectRef.current(hit.cell.dateKey);
      }
    };

    const handlePointerLeave = () => {
      latestPointer.active = false;
      pointerDownPos = null;
      if (!isOrbitDragging) {
        setCanvasCursor("grab");
      }
      hideHoverUI();
    };

    renderer.domElement.style.cursor = "grab";
    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointermove", handlePointerMove, { passive: true });
    renderer.domElement.addEventListener("pointerup", handlePointerUp);
    renderer.domElement.addEventListener("pointerleave", handlePointerLeave);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      containerRect = container.getBoundingClientRect();
      const nextW = Math.max(Math.floor(entry.contentRect.width), 260);
      const nextH = Math.max(Math.floor(entry.contentRect.height), 240);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
      stepFrame(true);
    });
    resizeObserver.observe(container);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (hoverRafId !== null) cancelAnimationFrame(hoverRafId);
      resizeObserver.disconnect();
      controls.removeEventListener("start", onControlsStart);
      controls.removeEventListener("end", onControlsEnd);
      controls.removeEventListener("change", onControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("pointerleave", handlePointerLeave);

      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement === canvasMount) {
        canvasMount.removeChild(renderer.domElement);
      }
    };
  }, [fieldSignature]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[300px] relative select-none touch-none overflow-hidden"
      aria-label="Interactive 3D career contribution pattern across 12 weeks — drag to orbit, scroll to zoom, hover a column to inspect day count"
    >
      <div ref={canvasMountRef} className="absolute inset-0" />

      {/* Zero-React-re-render floating tooltip updated directly via refs */}
      <div
        ref={tooltipRef}
        role="tooltip"
        style={{ opacity: 0, transform: "translate3d(12px, 12px, 0)" }}
        className="pointer-events-none absolute top-0 left-0 z-20 rounded-xl bg-[#0c1017]/[0.96] border border-white/[0.12] shadow-xl px-3 py-2 min-w-[168px] max-w-[220px] transition-opacity duration-100 will-change-transform"
      >
        <div
          ref={tooltipDateRef}
          className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary tabular-nums"
        />
        <div
          ref={tooltipCountRef}
          className="text-xs font-semibold text-on-surface mt-0.5 tabular-nums"
        />
        <div
          ref={tooltipTypesRef}
          className="text-[11px] text-on-surface-variant mt-0.5 leading-snug truncate"
        />
      </div>
    </div>
  );
}
