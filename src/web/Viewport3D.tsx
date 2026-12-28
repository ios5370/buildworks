import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Analysis, Project } from '../engine/types';
import { degToRad } from '../engine/units';
import { sectionAtX, sectionAtY, type SectionPolygon } from '../engine/sections';
import { poseSolid } from '../engine/mechanisms';

interface Props {
  project: Project;
  analysis: Analysis;
  selectedSolidId: string | null;
  selectedPartId?: string | null;
  /** Exact solid ids for the selected cut unit (empty/undefined when no unit is selected). */
  selectedUnitSolidIds?: string[];
  /** Part-definition context for traceability attributes/UI only; does NOT widen unit highlighting. */
  selectedPartContext?: string | null;
  /** Layer visibility keys that are hidden in this viewport (visual only; never changes analysis). */
  hiddenLayerKeys?: string[];
  /** Hidden solid ids derived from ancestor layer rows/selection; visual only. */
  hiddenSolidIds?: string[];
  /** Multiplicative visual opacity per solid id from the layer tree (0.02..1). */
  opacityBySolid?: Record<string, number>;
  /** Camera zoom-to-layer request; nonce changes on each request. */
  zoomRequest?: { center: [number, number, number]; span: number; nonce: number } | null;
  pose?: { motionId: string; t: number; otherMotionId?: string; otherT?: number } | null;
  poseConflict?: boolean;
  explode?: number;
  setExplode?: (v: number) => void;
  onPaletteDrop?: (payload: string, x: number, z: number) => void;
  onSelectSolid: (id: string | null) => void;
  showClearances: boolean;
  xray: boolean;
  isolate: boolean;
  clipY: number;
  clipX: number;
  setShowClearances: (v: boolean) => void;
  setXray: (v: boolean) => void;
  setIsolate: (v: boolean) => void;
  setClipY: (v: number) => void;
  setClipX: (v: number) => void;
}

function makeGableGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(0, h / 2);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  return geo;
}

/** Round 5: a finished planar profile extruded through the member width (no bounding-box proxy in the viewer). */
function makePrismGeometry(profile: Array<[number, number]>, d: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  profile.forEach(([x, y], i) => { if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -d / 2);
  geo.computeVertexNormals();
  return geo;
}

export default function Viewport3D(props: Props) {
  const { project, analysis, selectedSolidId, selectedPartId, selectedUnitSolidIds, hiddenLayerKeys, hiddenSolidIds, opacityBySolid, zoomRequest, pose, poseConflict, explode = 0, setExplode, onSelectSolid, showClearances, xray, isolate, clipY, clipX, setShowClearances, setXray, setIsolate, setClipY, setClipX } = props;
  const mountRef = useRef<HTMLDivElement>(null);
  const pickerRef=useRef<HTMLInputElement>(null);
  const [pickerOpen,setPickerOpen]=useState(false);
  const [partQuery,setPartQuery]=useState('');
  useEffect(()=>{setPickerOpen(false); setPartQuery('');},[project.id]);
  useEffect(()=>{if(pickerOpen)pickerRef.current?.focus();},[pickerOpen]);
  const pickerMatches=useMemo(()=>{
    const q=partQuery.trim().toLowerCase();
    return analysis.scene.solids.filter(s=>!s.visualOnly && (!q || [s.name,s.componentName,s.id,s.role].some(v=>String(v).toLowerCase().includes(q))));
  },[analysis.scene.solids,partQuery]);
  const stateRef = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    solidGroup?: THREE.Group;
    motionGroup?: THREE.Group;
    capGroup?: THREE.Group;
    clickable?: THREE.Mesh[];
    planes?: THREE.Plane[];
    raf?: number;
    resizeObs?: ResizeObserver;
  }>({});
  const propsRef = useRef(props);
  propsRef.current = props;

  // One-time scene setup
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef1f4');
    const camera = new THREE.PerspectiveCamera(42, 1, 1, 5000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x9a8f7f, 1.5);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 2.0);
    dir.position.set(-180, 340, -260);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -320;
    dir.shadow.camera.right = 320;
    dir.shadow.camera.top = 320;
    dir.shadow.camera.bottom = -320;
    dir.shadow.camera.far = 1200;
    scene.add(dir);
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.6);
    fill.position.set(260, 180, 240);
    scene.add(fill);

    const solidGroup = new THREE.Group();
    const motionGroup = new THREE.Group();
    const capGroup = new THREE.Group();
    scene.add(solidGroup, motionGroup, capGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 10;
    controls.maxDistance = 1800;

    stateRef.current.renderer = renderer;
    stateRef.current.scene = scene;
    stateRef.current.camera = camera;
    stateRef.current.controls = controls;
    stateRef.current.solidGroup = solidGroup;
    stateRef.current.motionGroup = motionGroup;
    stateRef.current.capGroup = capGroup;

    const resize = () => {
      const w = mount.clientWidth || 600;
      const h = mount.clientHeight || 400;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    stateRef.current.resizeObs = ro;

    const onDragOver = (e: DragEvent) => { if (e.dataTransfer?.types.includes('application/x-buildworks-palette')) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; } };
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('application/x-buildworks-palette')) return;
      e.preventDefault();
      const payload = e.dataTransfer.getData('application/x-buildworks-palette');
      if (!payload) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const mouse = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(mouse, camera);
      const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(ground, hit)) return;
      const p = propsRef.current;
      const x = Math.max(2, Math.min(p.project.space.width - 2, hit.x));
      const z = Math.max(2, Math.min(p.project.space.depth - 2, hit.z));
      p.onPaletteDrop?.(payload, x, z);
    };
    mount.addEventListener('dragover', onDragOver);
    mount.addEventListener('drop', onDrop);
    const animate = () => {
      controls.update();
      renderer.render(scene, camera);
      stateRef.current.raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(stateRef.current.raf ?? 0);
      mount.removeEventListener('dragover', onDragOver);
      mount.removeEventListener('drop', onDrop);
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  const framing = () => {
    const p = propsRef.current;
    const sp = p.project.space;
    const b = p.analysis.scene.bounds;
    if (b && p.analysis.scene.solids.length > 0) {
      const mcx = (b.min[0] + b.max[0]) / 2;
      const mcz = (b.min[2] + b.max[2]) / 2;
      const mcy = (b.min[1] + b.max[1]) / 2;
      const modelSpan = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2], b.max[1] - b.min[1], 24);
      return { tx: mcx, ty: Math.min(mcy, sp.height * 0.45), tz: mcz, span: modelSpan * 1.18, spaceSpan: Math.max(sp.width, sp.depth, sp.height) };
    }
    const span = Math.max(sp.width, sp.depth, sp.height);
    return { tx: sp.width / 2, ty: Math.min(sp.height * 0.3, 45), tz: sp.depth / 2, span, spaceSpan: span };
  };

  // Camera framing when project/space changes
  useEffect(() => {
    const { camera, controls } = stateRef.current;
    if (!camera || !controls) return;
    const sp = project.space;
    const f = framing();
    controls.target.set(f.tx, f.ty, f.tz);
    camera.up.set(0, 1, 0);
    camera.position.set(f.tx + f.span * 0.7, f.ty + f.span * 0.62, f.tz - f.span * 1.25);
    camera.near = Math.max(0.5, f.spaceSpan / 800);
    camera.far = Math.max(3000, f.spaceSpan * 12);
    camera.updateProjectionMatrix();
    // Keep the camera outside the model: prevents wheel-zoom from entering/clipping through geometry.
    controls.minDistance = Math.max(18, f.span * 0.55);
    controls.maxDistance = Math.max(400, f.span * 6);
    controls.update();
    setClipY(sp.height + 1);
    setClipX(sp.width + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.space.width, project.space.depth, project.space.height]);

  // Zoom-to-layer request from the layer tree: keep camera orientation, move orbit target and dolly to the layer bounds.
  useEffect(() => {
    if (!zoomRequest) return;
    const { camera, controls } = stateRef.current;
    if (!camera || !controls) return;
    const oldTarget = controls.target.clone();
    const dir = camera.position.clone().sub(oldTarget);
    if (dir.length() < 0.001) dir.set(0.7, 0.62, -1.25);
    dir.normalize();
    const target = new THREE.Vector3(zoomRequest.center[0], zoomRequest.center[1], zoomRequest.center[2]);
    const dist = Math.max(24, zoomRequest.span * 1.65);
    controls.target.copy(target);
    camera.position.copy(target).add(dir.multiplyScalar(dist));
    camera.updateProjectionMatrix();
    controls.update();
  }, [zoomRequest?.nonce]);

  const fitPreset = (preset: 'iso' | 'top' | 'front' | 'fit') => {
    const { camera, controls } = stateRef.current;
    if (!camera || !controls) return;
    const sp = propsRef.current.project.space;
    const f = framing();
    controls.target.set(f.tx, f.ty, f.tz);
    if (preset === 'top') {
      camera.up.set(0, 0, 1);
      camera.position.set(f.tx, f.ty + f.span * 2.0 + 40, f.tz + 0.01);
    } else if (preset === 'front') {
      camera.up.set(0, 1, 0);
      camera.position.set(f.tx, f.ty + f.span * 0.12, f.tz - f.span * 1.85);
    } else {
      camera.up.set(0, 1, 0);
      camera.position.set(f.tx + f.span * 0.7, f.ty + f.span * 0.62, f.tz - f.span * 1.25);
    }
    camera.near = Math.max(0.5, f.spaceSpan / 800);
    camera.far = Math.max(3000, f.spaceSpan * 12);
    camera.updateProjectionMatrix();
    controls.minDistance = Math.max(18, f.span * 0.55);
    controls.maxDistance = Math.max(400, f.span * 6);
    controls.update();
  };

  // Build floor + room shell
  useEffect(() => {
    const scene = stateRef.current.scene;
    if (!scene) return;
    const old = scene.getObjectByName('shell');
    if (old) {
      scene.remove(old);
      old.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | undefined;
        mat?.dispose();
      });
    }
    const shell = new THREE.Group();
    shell.name = 'shell';
    const sp = project.space;
    const floorGeo = new THREE.PlaneGeometry(sp.width, sp.depth);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xe7e3da, roughness: 0.95, metalness: 0 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(sp.width / 2, 0, sp.depth / 2);
    floor.receiveShadow = true;
    shell.add(floor);
    // 1 ft grid on floor
    const pts: number[] = [];
    for (let x = 0; x <= sp.width + 0.01; x += 12) pts.push(x, 0.02, 0, x, 0.02, sp.depth);
    for (let z = 0; z <= sp.depth + 0.01; z += 12) pts.push(0, 0.02, z, sp.width, 0.02, z);
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const grid = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0xc9d0d8, transparent: true, opacity: 0.6 }));
    shell.add(grid);
    // room wireframe edges
    const roomGeo = new THREE.BoxGeometry(sp.width, sp.height, sp.depth);
    const roomEdges = new THREE.LineSegments(new THREE.EdgesGeometry(roomGeo), new THREE.LineBasicMaterial({ color: 0x3a4b5e, transparent: true, opacity: 0.5 }));
    roomEdges.position.set(sp.width / 2, sp.height / 2, sp.depth / 2);
    shell.add(roomEdges);
    scene.add(shell);
    return () => {
      shell.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | undefined;
        mat?.dispose();
      });
    };
  }, [project.space.width, project.space.depth, project.space.height]);

  // Build solid meshes + existing objects
  useEffect(() => {
    const group = stateRef.current.solidGroup;
    if (!group) return;
    const disposeGroup = (g: THREE.Group) => {
      for (const child of [...g.children]) {
        g.remove(child);
        child.traverse((o) => {
          const m = o as THREE.Mesh;
          m.geometry?.dispose();
          const mat = m.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
          else mat?.dispose();
        });
      }
    };
    disposeGroup(group);
    const clickable: THREE.Mesh[] = [];
    const xr = propsRef.current.xray;
    const poseMotions = pose ? [pose.motionId, ...(pose.otherMotionId ? [pose.otherMotionId] : [])].map((id) => analysis.scene.motions.find((m) => m.id === id)).filter(Boolean) : [];
    const explodeY: Partial<Record<string, number>> = { roof: 34, gable: 24, rafter: 18, top: 12, sheathing: 6, shelf: 4 };
    for (const baseSolid of analysis.scene.solids) {
      let s = baseSolid;
      if (explode > 0.001) {
        const ey = (explodeY[baseSolid.role] ?? 0) * explode;
        const ez = (baseSolid.role === 'drawer' || baseSolid.role === 'door') ? -14 * explode : 0;
        if (ey || ez) s = { ...s, center: [s.center[0], s.center[1] + ey, s.center[2] + ez] };
      }
      for (const m of poseMotions) { if (m) s = poseSolid(s, m, m.id === pose?.motionId ? (pose?.t ?? 0) : (pose?.otherT ?? 0)); }
      const isPosedMoving = poseMotions.some((m) => m?.movingSolidIds.includes(baseSolid.id));
      let geo: THREE.BufferGeometry;
      if (s.shape === 'cylinder') geo = new THREE.CylinderGeometry(s.size[0] / 2, s.size[0] / 2, s.size[1], 24);
      else if (s.shape === 'gable') geo = makeGableGeometry(s.size[0], s.size[1], s.size[2]);
      else if (s.shape === 'prism' && s.profile && s.profile.length >= 3) geo = makePrismGeometry(s.profile, s.size[2]);
      else geo = new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]);
      const opacity = (xr ? (s.visualOnly ? 0.08 : 0.26) : Math.min(1, s.opacity)) * (opacityBySolid?.[s.id] ?? 1);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(s.color),
        roughness: s.role === 'roof' ? 0.88 : 0.74,
        metalness: s.role === 'caster' || s.role === 'decor' ? 0.45 : 0.02,
        transparent: opacity < 0.999,
        opacity,
        depthWrite: opacity > 0.9,
        side: THREE.DoubleSide,
        // Push the shaded faces a hair away from the viewer so the fine black edge lines
        // drawn on the exact solid faces never z-fight, even where two pieces butt together.
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      if (isPosedMoving && poseConflict) {
        mat.color.setHex(0xdc2626);
        mat.emissive = new THREE.Color(0x991b1b);
        mat.emissiveIntensity = 0.75;
        mat.opacity = Math.min(1, Math.max(0.88, opacity));
        mat.transparent = mat.opacity < 0.999;
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(s.center[0], s.center[1], s.center[2]);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(degToRad(s.rotX), degToRad(s.rotY), degToRad(s.rotZ));
      mesh.castShadow = !xr && opacity > 0.5;
      mesh.receiveShadow = !xr;
      mesh.userData = { solidId: s.id, poseConflict: isPosedMoving && !!poseConflict, baseOpacity: opacity };
      group.add(mesh);
      // Fine black outline on every physical solid. Each box/cylinder/gable gets its own edges at
      // the true joint faces, so abutting boards remain legible even when their fills are similar.
      const edgeGeo = new THREE.EdgesGeometry(geo, 35);
      const edgeMat = new THREE.LineBasicMaterial({ color: 0x0b0f14, transparent: false, opacity: 1, depthWrite: false });
      const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
      edgeLines.position.copy(mesh.position);
      edgeLines.rotation.copy(mesh.rotation);
      edgeLines.renderOrder = 1;
      edgeLines.userData = { solidEdgeFor: s.id, isSolidOutline: true };
      group.add(edgeLines);
      if (!s.visualOnly) clickable.push(mesh);
    }
    // Round 4: geometry-derived physical envelope diagnostics (visual overlays only, never collision/purchase inputs)
    for (const ov of analysis.envelope?.physical?.overlays ?? []) {
      if (!ov.center || !ov.size || ov.size.some((v) => !(v > 0))) continue;
      const geo = new THREE.BoxGeometry(Math.max(0.6, ov.size[0]), Math.max(0.6, ov.size[1]), Math.max(0.6, ov.size[2]));
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(ov.color), transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(ov.center[0], ov.center[1], ov.center[2]);
      mesh.renderOrder = 3;
      mesh.userData = { envelopeOverlay: ov.id };
      group.add(mesh);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: new THREE.Color(ov.color), transparent: true, opacity: 0.95 }));
      edge.position.copy(mesh.position); edge.renderOrder = 4; edge.userData = { envelopeOverlay: ov.id };
      group.add(edge);
    }
    // existing objects / reference assets / scale figures (not cut parts, never purchased)
    const hiddenSetBuild = new Set(hiddenSolidIds ?? []);
    for (const s of analysis.scene.existingSolids) {
      if (hiddenSetBuild.has(s.id)) continue;
      const isPerson = s.layer === 'person';
      const isReference = s.layer === 'reference' || !!s.layer && !['person'].includes(s.layer) && analysis.scene.existingSolids.length >= 0 && s.color === '#7da36b';
      if (isPerson) {
        const g = new THREE.Group();
        const baseY = s.center[1] - s.size[1] / 2;
        const H = s.size[1], W = s.size[0];
        const skin = new THREE.MeshStandardMaterial({ color: 0x506b86, roughness: 0.85, metalness: 0.02 });
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.2, W * 0.23, H * 0.38, 12), skin);
        torso.position.set(s.center[0], baseY + H * 0.67, s.center[2]); torso.castShadow = true; g.add(torso);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.06, W * 0.07, H * 0.05, 10), skin);
        neck.position.set(s.center[0], baseY + H * 0.875, s.center[2]); g.add(neck);
        const head = new THREE.Mesh(new THREE.SphereGeometry(W * 0.155, 16, 12), skin);
        head.position.set(s.center[0], baseY + H * 0.925, s.center[2]); head.castShadow = true; g.add(head);
        for (const sx of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.085, W * 0.075, H * 0.46, 10), skin);
          leg.position.set(s.center[0] + sx * W * 0.12, baseY + H * 0.23, s.center[2]); leg.castShadow = true; g.add(leg);
        }
        // plan footprint outline so the figure is visible from top/plan views
        const foot = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, 0.05, s.size[2])), new THREE.LineBasicMaterial({ color: 0x2c4a66, transparent: true, opacity: 0.65 }));
        foot.position.set(s.center[0], baseY + 0.06, s.center[2]); g.add(foot);
        group.add(g);
        continue;
      }
      const color = isReference ? 0x5f8d6a : 0xe08a34;
      const geo = new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]);
      const exFactor = opacityBySolid?.[s.id] ?? 1;
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), transparent: true, opacity: (s.layer === 'reference' ? 0.32 : 0.55) * exFactor, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(s.center[0], s.center[1], s.center[2]);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = degToRad(s.rotY);
      group.add(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: isReference ? 0x2f5a3b : 0x9a4f10, transparent: true, opacity: (s.layer === 'reference' ? 0.65 : 1) * exFactor }));
      edges.position.copy(mesh.position);
      edges.rotation.copy(mesh.rotation);
      group.add(edges);
    }
    stateRef.current.clickable = clickable;
    // apply current clipping planes & isolate
    applyVisualState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, xray, pose?.motionId, pose?.t, pose?.otherMotionId, pose?.otherT, poseConflict, explode, opacityBySolid, hiddenSolidIds]);

  // Motions / clearance envelopes
  useEffect(() => {
    const group = stateRef.current.motionGroup;
    if (!group) return;
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | undefined;
        mat?.dispose();
      });
    }
    if (!showClearances) return;
    for (const m of analysis.scene.motions) {
      const color = m.kind === 'access' ? 0xd97706 : m.kind === 'caster' ? 0x64748b : 0xdc2626;
      for (const env of m.envelopes) {
        const geo = new THREE.BoxGeometry(env.size[0], env.size[1], env.size[2]);
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: m.kind === 'access' ? 0.065 : 0.11, depthWrite: false, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(env.center[0], env.center[1], env.center[2]);
        mesh.rotation.order = 'YXZ';
        mesh.rotation.y = degToRad(env.rotY);
        mesh.renderOrder = 2;
        group.add(mesh);
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: true, opacity: m.kind === 'access' ? 0.38 : 0.5 }));
        edges.position.copy(mesh.position);
        edges.rotation.copy(mesh.rotation);
        group.add(edges);
      }
    }
  }, [analysis, showClearances]);

  // Solid section caps: filled cross-sections at the active cut planes, with declared voids kept open.
  // These meshes are visual only and never feed collision, stock or takeoff geometry.
  useEffect(() => {
    const group = stateRef.current.capGroup;
    if (!group) return;
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
    }
    const sp = project.space;
    const addCaps = (caps: SectionPolygon[], plane: 'horizontal' | 'verticalX', coord: number) => {
      for (const c of caps) {
        const shape = new THREE.Shape();
        c.outer.forEach((p, i) => { if (i === 0) shape.moveTo(p[0], p[1]); else shape.lineTo(p[0], p[1]); });
        shape.closePath();
        for (const hole of c.holes) {
          const path = new THREE.Path();
          hole.forEach((p, i) => { if (i === 0) path.moveTo(p[0], p[1]); else path.lineTo(p[0], p[1]); });
          path.closePath();
          shape.holes.push(path);
        }
        const geo = new THREE.ShapeGeometry(shape);
        const color = new THREE.Color(c.color).lerp(new THREE.Color('#fff4dc'), 0.12);
        const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: false, depthWrite: true });
        const mesh = new THREE.Mesh(geo, mat);
        if (plane === 'horizontal') { mesh.rotation.x = Math.PI / 2; mesh.position.set(0, coord + 0.012, 0); }
        else { mesh.rotation.y = Math.PI / 2; mesh.position.set(coord + 0.012, 0, 0); }
        mesh.renderOrder = 3;
        mesh.userData = { sectionCap: true, solidId: c.solidId, plane, coord };
        group.add(mesh);
        // outline the cut boundary and any voids (black edge so color is never the only signal)
        const outlinePts: THREE.Vector3[] = [];
        const pushRing = (ring: Array<[number, number]>) => {
          for (let i = 0; i < ring.length; i++) {
            const a = ring[i], b = ring[(i + 1) % ring.length];
            if (plane === 'horizontal') { outlinePts.push(new THREE.Vector3(a[0], coord + 0.02, a[1]), new THREE.Vector3(b[0], coord + 0.02, b[1])); }
            else { outlinePts.push(new THREE.Vector3(coord + 0.02, a[1], -a[0]), new THREE.Vector3(coord + 0.02, b[1], -b[0])); }
          }
        };
        pushRing(c.outer); c.holes.forEach(pushRing);
        const lineGeo = new THREE.BufferGeometry().setFromPoints(outlinePts);
        const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x1f2937 }));
        lines.renderOrder = 4;
        group.add(lines);
      }
    };
    let capCount = 0;
    if (clipY < sp.height - 0.05) { const caps = sectionAtY(analysis.scene, clipY); capCount += caps.length; addCaps(caps, 'horizontal', clipY); }
    if (clipX < sp.width - 0.05) { const caps = sectionAtX(analysis.scene, clipX); capCount += caps.length; addCaps(caps, 'verticalX', clipX); }
    mountRef.current?.closest('.viewport3d-wrap')?.setAttribute('data-section-caps', String(capCount));
    if (stateRef.current.controls) stateRef.current.controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, clipX, clipY, project.space.width, project.space.height]);

  // Clipping + selection + isolate
  const applyVisualState = () => {
    const { solidGroup, controls } = stateRef.current;
    if (!solidGroup) return;
    const p = propsRef.current;
    const sp = p.project.space;
    const planes: THREE.Plane[] = [];
    if (p.clipY < sp.height - 0.05) planes.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), p.clipY));
    if (p.clipX < sp.width - 0.05) planes.push(new THREE.Plane(new THREE.Vector3(-1, 0, 0), p.clipX));
    const selected = p.selectedSolidId ? p.analysis.scene.solids.find((s) => s.id === p.selectedSolidId) : undefined;
    const unitSolidIds = new Set(p.selectedUnitSolidIds ?? []);
    const hiddenSolidIds = new Set(p.hiddenSolidIds ?? []);
    const solidVisible = (sid: string) => {
      const s = p.analysis.scene.solids.find((x) => x.id === sid);
      if (!s) return true;
      if (hiddenSolidIds.has(sid)) return false;
      // Hiding by layer is visual only. A selected piece is always revealed temporarily.
      const isSelectedNow = sid === p.selectedSolidId || unitSolidIds.has(sid) || !!(p.selectedPartId && s.partIds.includes(p.selectedPartId));
      if (isSelectedNow) return true;
      return !p.isolate || !selected || s.role === selected.role;
    };
    solidGroup.traverse((o) => {
      const lines = o as THREE.LineSegments;
      if (lines.isLineSegments && lines.userData?.solidEdgeFor) {
        const lm = lines.material as THREE.LineBasicMaterial;
        lm.clippingPlanes = planes.length ? planes : null;
        const edgeSid = lines.userData.solidEdgeFor as string;
        const edgeFactor = p.opacityBySolid?.[edgeSid] ?? 1;
        lm.opacity = (p.xray ? 0.72 : 1) * edgeFactor;
        lm.transparent = !!p.xray || edgeFactor < 0.999;
        lm.needsUpdate = true;
        lines.visible = solidVisible(lines.userData.solidEdgeFor as string);
        return;
      }
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat || !mat.isMeshStandardMaterial) return;
      mat.clippingPlanes = planes.length ? planes : null;
      mat.clipShadows = true;
      mat.needsUpdate = true;
      const sid = mesh.userData?.solidId as string | undefined;
      if (sid) {
        const s = p.analysis.scene.solids.find((x) => x.id === sid);
        mesh.visible = solidVisible(sid);
        const isHighlighted = sid === p.selectedSolidId || unitSolidIds.has(sid) || !!(p.selectedPartId && s?.partIds.includes(p.selectedPartId));
        const conflict = !!mesh.userData?.poseConflict;
        const baseOp = typeof mesh.userData?.baseOpacity === 'number' ? mesh.userData.baseOpacity : 1;
        mat.opacity = baseOp * (p.opacityBySolid?.[sid] ?? 1);
        mat.transparent = mat.opacity < 0.999;
        mat.depthWrite = mat.opacity > 0.9;
        if (conflict) { if (mat.emissive) mat.emissive.setHex(0x991b1b); if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = 0.75; }
        else { if (mat.emissive) mat.emissive.setHex(isHighlighted ? 0x8a4a00 : 0x000000); if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = isHighlighted ? 1.15 : 0; }
      }
    });
    if (controls) controls.update();
  };
  useEffect(() => {
    applyVisualState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipX, clipY, selectedSolidId, selectedPartId, selectedUnitSolidIds, hiddenLayerKeys, hiddenSolidIds, opacityBySolid, isolate, analysis, xray, pose?.t, pose?.motionId, pose?.t, pose?.otherT, poseConflict]);

  // Click / drag selection
  useEffect(() => {
    const renderer = stateRef.current.renderer;
    const camera = stateRef.current.camera;
    if (!renderer || !camera) return;
    const el = renderer.domElement;
    let downX = 0, downY = 0;
    let pointer: number | null = null;
    const onDown = (e: PointerEvent) => { if(!e.isPrimary || e.button!==0){pointer=null;return;} pointer=e.pointerId;downX = e.clientX; downY = e.clientY; };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== pointer || !e.isPrimary || e.button!==0) {pointer=null;return;}
      pointer=null;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const rect = el.getBoundingClientRect();
      const mouse = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      camera.updateMatrixWorld();
      ray.setFromCamera(mouse, camera);
      const meshes = (stateRef.current.clickable ?? []).filter((m) => m.visible);
      const hits = ray.intersectObjects(meshes, false);
      const valid = hits.find(hit=>{
        const m=hit.object as THREE.Mesh;
        const planes=(m.material as THREE.Material).clippingPlanes ?? [];
        return !planes.some(plane=>plane.distanceToPoint(hit.point)<-1e-6);
      });
      if (valid) {
        const id = valid.object.userData?.solidId as string | undefined;
        propsRef.current.onSelectSolid(id ?? null);
      }

    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
    };
  }, []);

  const sp = project.space;
  const unitSet = new Set(props.selectedUnitSolidIds ?? []);
  const hiddenSet = new Set(props.hiddenSolidIds ?? []);
  const visibleSolidCount = analysis.scene.solids.filter((s) => !hiddenSet.has(s.id) || unitSet.has(s.id) || s.id === selectedSolidId || (!!selectedPartId && s.partIds.includes(selectedPartId))).length;
  return (
    <div className="viewport3d-wrap" data-selected-part={props.selectedPartContext ?? selectedPartId ?? ''} data-selected-solid={selectedSolidId ?? ''} data-selected-unit-solids={(props.selectedUnitSolidIds ?? []).join(',')} data-outlined-solids={analysis.scene.solids.length} data-visible-solids={visibleSolidCount} data-pose-motion={pose?.motionId ?? ''} data-pose-t={pose ? pose.t.toFixed(3) : ''} data-pose-conflict={poseConflict ? '1' : '0'} data-explode={explode.toFixed(2)}>
      <div className="vp-topbar">
        <div className="vp-toggles">
          <label><input type="checkbox" checked={showClearances} onChange={(e) => setShowClearances(e.target.checked)} /> Clearances</label>
          <label><input type="checkbox" checked={xray} onChange={(e) => setXray(e.target.checked)} /> Transparent layers</label>
          <label title="Show only solids with the same layer/role as the selected board"><input type="checkbox" checked={isolate} disabled={!selectedSolidId} onChange={(e) => setIsolate(e.target.checked)} /> Isolate selected layer</label>
          {setExplode && <label className="vp-explode" title="Visual-only exploded assembly view (does not change geometry, collisions or takeoff)">Exploded <input type="range" min={0} max={1} step={0.05} value={explode} onChange={(e) => setExplode(Number(e.target.value))} /><span>{Math.round(explode * 100)}%</span></label>}
        </div>
        <div className="vp-hint">Click any board or part to inspect it • Drag orbit • Right-drag pan • Wheel zoom • Double-click canvas to fit</div>
        <div className="vp-camera-bar">
          <button onClick={() => fitPreset('iso')} title="Isometric view">Iso</button>
          <button onClick={() => fitPreset('top')} title="Top-down plan view">Top</button>
          <button onClick={() => fitPreset('front')} title="Front elevation view">Front</button>
          <button onClick={() => fitPreset('fit')} title="Fit whole model to view (or double-click the canvas)">Fit</button>
          <button onClick={()=>setPickerOpen(v=>!v)} aria-expanded={pickerOpen} title="Find and inspect a real modeled part by name">Find part</button>
        </div>
      </div>
      {pickerOpen && <div className="vp-part-picker" role="region" aria-label="Find modeled part">
        <div className="row-between"><label htmlFor={`part-search-${project.id}`}>Find a modeled part</label><button className="btn btn-ghost btn-sm" onClick={()=>setPickerOpen(false)} aria-label="Close part finder">Close</button></div>
        <input ref={pickerRef} id={`part-search-${project.id}`} value={partQuery} onChange={e=>setPartQuery(e.target.value)} placeholder="Search part or module name…" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setPickerOpen(false);}}}/>
        <div className="muted small">{pickerMatches.length} matched · choose a part to highlight and inspect. {pickerMatches.length>60?'Showing first 60; search to narrow.':''}</div>
        <div className="vp-part-picker-list">{pickerMatches.slice(0,60).map(s=><button key={s.id} className={`vp-part-choice ${s.id===selectedSolidId?'selected':''}`} onClick={()=>{onSelectSolid(s.id);setPickerOpen(false);}}><strong>{s.name}</strong><small>{s.componentName} · {s.role}{hiddenSet.has(s.id)?' · hidden (select to reveal)':''}</small></button>)}</div>
      </div>}
      <div className="vp-canvas-frame">
        <div ref={mountRef} className="viewport3d-canvas" onDoubleClick={() => fitPreset('fit')} />
      </div>
      <div className="vp-bottombar">
        <div className="vp-legend">
          <span><i style={{ background: '#c8a36b' }} /> Wood / sheathing</span>
          <span><i style={{ background: '#e08a34' }} /> Existing object</span>
          <span><i style={{ background: '#506b86' }} /> Scale figure (reference)</span>
          <span><i style={{ background: '#5f8d6a' }} /> Reference-only object</span>
          <span><i className="dash" /> Moving clearance</span>
          <span><i className="hatch" /> Access zone</span>
        </div>
        <div className="vp-slices">
          <label>Horizontal cutaway <span>{clipY >= sp.height ? 'off' : `${Math.max(0, clipY).toFixed(0)} in`}</span>
            <input type="range" min={0} max={sp.height + 1} step={1} value={Math.min(clipY, sp.height + 1)} onChange={(e) => setClipY(Number(e.target.value))} />
            <button onClick={() => setClipY(sp.height + 1)}>Off</button>
          </label>
          <label>Vertical cutaway (X) <span>{clipX >= sp.width ? 'off' : `${Math.max(0, clipX).toFixed(0)} in`}</span>
            <input type="range" min={0} max={sp.width + 1} step={1} value={Math.min(clipX, sp.width + 1)} onChange={(e) => setClipX(Number(e.target.value))} />
            <button onClick={() => setClipX(sp.width + 1)}>Off</button>
          </label>
        </div>
      </div>
    </div>
  );
}
