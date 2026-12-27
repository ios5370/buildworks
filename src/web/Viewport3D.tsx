import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Analysis, Project } from '../engine/types';
import { degToRad } from '../engine/units';

interface Props {
  project: Project;
  analysis: Analysis;
  selectedSolidId: string | null;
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

export default function Viewport3D(props: Props) {
  const { project, analysis, selectedSolidId, onSelectSolid, showClearances, xray, isolate, clipY, clipX, setShowClearances, setXray, setIsolate, setClipY, setClipX } = props;
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    solidGroup?: THREE.Group;
    motionGroup?: THREE.Group;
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
    scene.add(solidGroup, motionGroup);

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

    const animate = () => {
      controls.update();
      renderer.render(scene, camera);
      stateRef.current.raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(stateRef.current.raf ?? 0);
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
    controls.update();
    setClipY(sp.height + 1);
    setClipX(sp.width + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.space.width, project.space.depth, project.space.height]);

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
    for (const s of analysis.scene.solids) {
      let geo: THREE.BufferGeometry;
      if (s.shape === 'cylinder') geo = new THREE.CylinderGeometry(s.size[0] / 2, s.size[0] / 2, s.size[1], 24);
      else if (s.shape === 'gable') geo = makeGableGeometry(s.size[0], s.size[1], s.size[2]);
      else geo = new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]);
      const opacity = xr ? (s.visualOnly ? 0.08 : 0.26) : Math.min(1, s.opacity);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(s.color),
        roughness: s.role === 'roof' ? 0.88 : 0.74,
        metalness: s.role === 'caster' || s.role === 'decor' ? 0.45 : 0.02,
        transparent: opacity < 0.999,
        opacity,
        depthWrite: opacity > 0.9,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(s.center[0], s.center[1], s.center[2]);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(degToRad(s.rotX), degToRad(s.rotY), degToRad(s.rotZ));
      mesh.castShadow = !xr && opacity > 0.5;
      mesh.receiveShadow = !xr;
      mesh.userData = { solidId: s.id };
      group.add(mesh);
      if (!s.visualOnly) clickable.push(mesh);
    }
    // existing objects (not selectable as cut parts; still shown prominently)
    for (const s of analysis.scene.existingSolids) {
      const geo = new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]);
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#e08a34'), transparent: true, opacity: 0.55, roughness: 0.8, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(s.center[0], s.center[1], s.center[2]);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = degToRad(s.rotY);
      group.add(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x9a4f10 }));
      edges.position.copy(mesh.position);
      edges.rotation.copy(mesh.rotation);
      group.add(edges);
    }
    stateRef.current.clickable = clickable;
    // apply current clipping planes & isolate
    applyVisualState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, xray]);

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
    solidGroup.traverse((o) => {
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
        const visible = !p.isolate || !selected || !s || s.role === selected.role;
        mesh.visible = visible;
        if (mat.emissive) mat.emissive.setHex(sid === p.selectedSolidId ? 0x7a3a00 : 0x000000);
        if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = sid === p.selectedSolidId ? 0.85 : 0;
      }
    });
    if (controls) controls.update();
  };
  useEffect(() => {
    applyVisualState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipX, clipY, selectedSolidId, isolate, analysis, xray]);

  // Click / drag selection
  useEffect(() => {
    const renderer = stateRef.current.renderer;
    const camera = stateRef.current.camera;
    if (!renderer || !camera) return;
    const el = renderer.domElement;
    let downX = 0, downY = 0;
    const onDown = (e: PointerEvent) => { downX = e.clientX; downY = e.clientY; };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const rect = el.getBoundingClientRect();
      const mouse = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(mouse, camera);
      const meshes = (stateRef.current.clickable ?? []).filter((m) => m.visible);
      const hits = ray.intersectObjects(meshes, false);
      if (hits.length) {
        const id = hits[0].object.userData?.solidId as string | undefined;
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
  return (
    <div className="viewport3d-wrap">
      <div ref={mountRef} className="viewport3d-canvas" />
      <div className="vp-camera-bar">
        <button onClick={() => fitPreset('iso')} title="Isometric view">Iso</button>
        <button onClick={() => fitPreset('top')} title="Top-down plan view">Top</button>
        <button onClick={() => fitPreset('front')} title="Front elevation view">Front</button>
        <button onClick={() => fitPreset('fit')} title="Fit model to view">Fit</button>
      </div>
      <div className="vp-toggles">
        <label><input type="checkbox" checked={showClearances} onChange={(e) => setShowClearances(e.target.checked)} /> Clearances</label>
        <label><input type="checkbox" checked={xray} onChange={(e) => setXray(e.target.checked)} /> Transparent layers</label>
        <label title="Show only solids with the same layer/role as the selected board"><input type="checkbox" checked={isolate} disabled={!selectedSolidId} onChange={(e) => setIsolate(e.target.checked)} /> Isolate selected layer</label>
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
      <div className="vp-legend">
        <span><i style={{ background: '#c8a36b' }} /> Wood / sheathing</span>
        <span><i style={{ background: '#e08a34' }} /> Existing object</span>
        <span><i className="dash" /> Moving clearance</span>
        <span><i className="hatch" /> Access zone</span>
      </div>
      <div className="vp-hint">Click any board or part to inspect dimensions, stock source, sibling cuts and install step • Drag orbit • Right-drag pan • Wheel zoom</div>
    </div>
  );
}
