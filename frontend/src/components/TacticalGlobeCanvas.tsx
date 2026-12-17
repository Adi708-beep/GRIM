import { memo, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { feature } from "topojson-client";
import land110m from "world-atlas/land-110m.json";
import type { EnsoRegionProfile } from "../types/enso";

interface TacticalGlobeCanvasProps {
  regions: EnsoRegionProfile[];
  selectedRegion: EnsoRegionProfile | null;
  focusTrigger: number;
  latestOni: number;
  latestMonth: string;
  dataSource: string;
  onSelectRegion: (region: EnsoRegionProfile) => void;
}

const GLOBE_RADIUS = 2.0;

function latLonToVec3(latDeg: number, lonDeg: number, radius: number): THREE.Vector3 {
  const phi = (90 - latDeg) * (Math.PI / 180);
  const theta = (lonDeg + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

function vec3ToLatLon(v: THREE.Vector3): { lat: number; lon: number } {
  const n = v.clone().normalize();
  const lat = 90 - Math.acos(Math.max(-1, Math.min(1, n.y))) * (180 / Math.PI);
  const theta = Math.atan2(n.z, -n.x);
  let lon = theta * (180 / Math.PI) - 180;
  if (lon < -180) lon += 360;
  if (lon > 180) lon -= 360;
  return { lat, lon };
}

function buildWorldLandDots(): { positions: Float32Array; colors: Float32Array } {
  const width = 720;
  const height = 360;
  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext("2d");

  const positions: number[] = [];
  const colors: number[] = [];

  if (ctx) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);

    const topo = land110m as unknown as {
      type: "Topology";
      objects: { land: unknown };
    };
    const geo = feature(topo as never, topo.objects.land as never) as unknown as {
      type: string;
      features?: Array<{ geometry: { type: string; coordinates: unknown } }>;
      geometry?: { type: string; coordinates: unknown };
    };

    const drawRing = (ring: number[][]) => {
      if (!ring.length) return;
      for (let i = 0; i < ring.length; i++) {
        const [lon, lat] = ring[i];
        const x = ((lon + 180) / 360) * width;
        const y = ((90 - lat) / 180) * height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    const drawGeom = (geom: { type: string; coordinates: unknown }) => {
      ctx.beginPath();
      if (geom.type === "Polygon") {
        (geom.coordinates as number[][][]).forEach(drawRing);
      } else if (geom.type === "MultiPolygon") {
        (geom.coordinates as number[][][][]).forEach((poly) => poly.forEach(drawRing));
      }
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    };

    if (geo.type === "FeatureCollection" && geo.features) {
      geo.features.forEach((f) => drawGeom(f.geometry));
    } else if (geo.geometry) {
      drawGeom(geo.geometry);
    }

    const img = ctx.getImageData(0, 0, width, height).data;
    const latStep = 1.6;
    for (let lat = -82; lat <= 84; lat += latStep) {
      const cosLat = Math.max(0.22, Math.cos((lat * Math.PI) / 180));
      const lonStep = latStep / cosLat;
      for (let lon = -180; lon < 180; lon += lonStep) {
        const px = Math.min(width - 1, Math.max(0, Math.floor(((lon + 180) / 360) * width)));
        const py = Math.min(height - 1, Math.max(0, Math.floor(((90 - lat) / 180) * height)));
        const brightness = img[(py * width + px) * 4];
        if (brightness > 110) {
          const p = latLonToVec3(lat, lon, GLOBE_RADIUS + 0.008);
          positions.push(p.x, p.y, p.z);
          const shade = 0.62 + 0.34 * ((brightness / 255) * 0.7 + (Math.sin(lat * 0.3) + 1) * 0.15);
          colors.push(shade, shade * 1.01, shade * 1.03);
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
  };
}

function buildHotspotPlume(
  regions: EnsoRegionProfile[],
  latestOni: number
): {
  plumeGeo: THREE.BufferGeometry;
  raysGeo: THREE.BufferGeometry;
} {
  const plumePos: number[] = [];
  const plumeCol: number[] = [];
  const rayPos: number[] = [];
  const rayCol: number[] = [];

  const isCool = latestOni <= -0.5;
  const warmPrimary = new THREE.Color(isCool ? "#38BDF8" : "#FF9F1C");
  const warmTip = new THREE.Color(isCool ? "#93C5FD" : "#FF3B30");
  const goldAccent = new THREE.Color("#FFB703");

  regions.forEach((reg) => {
    const isCore = reg.id === "nino34";
    const isCoastal = reg.id === "peru";
    const count = isCore ? 260 : isCoastal ? 140 : 65;
    const spread = isCore ? 14.0 : isCoastal ? 8.0 : 5.5;
    const maxRay = isCore ? 0.56 : isCoastal ? 0.34 : 0.22;

    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random scatter for crisp repeatable clusters
      const s1 = Math.sin(i * 12.9898 + reg.lat * 78.233) * 43758.5453;
      const s2 = Math.sin(i * 45.164 + reg.lon * 91.173) * 29173.123;
      const u = s1 - Math.floor(s1);
      const v = s2 - Math.floor(s2);
      const ang = u * Math.PI * 2;
      const dist = Math.pow(v, 0.7) * spread;
      const dLat = Math.sin(ang) * dist * 0.65;
      const dLon = Math.cos(ang) * dist * (isCore ? 2.2 : 1.2);

      const base = latLonToVec3(reg.lat + dLat, reg.lon + dLon, GLOBE_RADIUS + 0.02);
      plumePos.push(base.x, base.y, base.z);
      const c = i % 3 === 0 ? warmTip : i % 2 === 0 ? warmPrimary : goldAccent;
      plumeCol.push(c.r, c.g, c.b);

      if (i % (isCore ? 4 : 6) === 0) {
        const normal = base.clone().normalize();
        const rayLen = 0.06 + (1 - v) * maxRay;
        const tip = base.clone().addScaledVector(normal, rayLen);
        rayPos.push(base.x, base.y, base.z, tip.x, tip.y, tip.z);
        rayCol.push(warmPrimary.r, warmPrimary.g, warmPrimary.b, warmTip.r, warmTip.g, warmTip.b);
      }
    }
  });

  const plumeGeo = new THREE.BufferGeometry();
  plumeGeo.setAttribute("position", new THREE.Float32BufferAttribute(plumePos, 3));
  plumeGeo.setAttribute("color", new THREE.Float32BufferAttribute(plumeCol, 3));

  const raysGeo = new THREE.BufferGeometry();
  raysGeo.setAttribute("position", new THREE.Float32BufferAttribute(rayPos, 3));
  raysGeo.setAttribute("color", new THREE.Float32BufferAttribute(rayCol, 3));

  return { plumeGeo, raysGeo };
}

export const TacticalGlobeCanvas = memo(function TacticalGlobeCanvas({
  regions,
  selectedRegion,
  focusTrigger,
  latestOni,
  latestMonth,
  dataSource,
  onSelectRegion,
}: TacticalGlobeCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const targetCameraPosRef = useRef<THREE.Vector3 | null>(null);
  const autoRotateResumeAtRef = useRef<number>(0);
  const markerMeshesRef = useRef<Array<{ mesh: THREE.Mesh; ring: THREE.Mesh; region: EnsoRegionProfile }>>([]);
  const onSelectRef = useRef(onSelectRegion);
  onSelectRef.current = onSelectRegion;

  const [hoveredRegion, setHoveredRegion] = useState<EnsoRegionProfile | null>(null);
  const [cameraCoord, setCameraCoord] = useState<string>("0.0°N, 140.0°W");

  // Smoothly focus camera toward a region when selected via table, legend, or marker
  useEffect(() => {
    if (!selectedRegion || focusTrigger === 0) return;
    const desiredDir = latLonToVec3(selectedRegion.lat, selectedRegion.lon, 1).normalize();
    const currentDist = cameraRef.current ? cameraRef.current.position.length() : 5.0;
    targetCameraPosRef.current = desiredDir.multiplyScalar(Math.max(4.1, Math.min(5.4, currentDist)));
    autoRotateResumeAtRef.current = performance.now() + 4500;
  }, [selectedRegion, focusTrigger]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 520;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    // Start facing Niño 3.4 / Pacific / Americas / Maritime rim cleanly
    const initPos = latLonToVec3(8, -145, 5.15);
    camera.position.copy(initPos);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3.3;
    controls.maxDistance = 7.4;
    controls.rotateSpeed = 0.65;
    controls.zoomSpeed = 0.75;
    controlsRef.current = controls;

    controls.addEventListener("start", () => {
      targetCameraPosRef.current = null;
      autoRotateResumeAtRef.current = performance.now() + 3000;
    });
    controls.addEventListener("end", () => {
      autoRotateResumeAtRef.current = performance.now() + 2600;
    });

    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    // 1. Obsidian core sphere
    const coreGeo = new THREE.SphereGeometry(GLOBE_RADIUS - 0.012, 64, 64);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x07080b });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    globeGroup.add(coreMesh);

    // 2. Subtle atmospheric Fresnel rim glow
    const rimGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.075, 48, 48);
    const rimMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        glowColor: { value: new THREE.Color("#94A3B8") },
      },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.62 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(glowColor, clamp(intensity * 0.42, 0.0, 0.45));
        }
      `,
    });
    globeGroup.add(new THREE.Mesh(rimGeo, rimMat));

    // 3. World continent halftone dot-matrix
    const { positions, colors } = buildWorldLandDots();
    const landGeo = new THREE.BufferGeometry();
    landGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    landGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const landMat = new THREE.PointsMaterial({
      size: 0.024,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true,
    });
    globeGroup.add(new THREE.Points(landGeo, landMat));

    // 4. Lat/Lon wireframe rings
    const wireMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
    });
    const eqMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.25,
    });
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lon = -180; lon <= 180; lon += 4) {
        pts.push(latLonToVec3(lat, lon, GLOBE_RADIUS + 0.002));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      globeGroup.add(new THREE.Line(g, lat === 0 ? eqMat : wireMat));
    }
    for (let lon = -180; lon < 180; lon += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -90; lat <= 90; lat += 4) {
        pts.push(latLonToVec3(lat, lon, GLOBE_RADIUS + 0.002));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      globeGroup.add(new THREE.Line(g, lon === 0 ? eqMat : wireMat));
    }

    // 5. Dashed orbital telemetry rings
    const orbitPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 140; i++) {
      const a = (i / 140) * Math.PI * 2;
      orbitPts.push(new THREE.Vector3(Math.cos(a) * 2.38, Math.sin(a) * 0.45, Math.sin(a) * 2.38));
    }
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts);
    const orbitMat = new THREE.LineDashedMaterial({
      color: 0x9ca3af,
      dashSize: 0.08,
      gapSize: 0.06,
      transparent: true,
      opacity: 0.35,
    });
    const orbitLine = new THREE.Line(orbitGeo, orbitMat);
    orbitLine.computeLineDistances();
    globeGroup.add(orbitLine);

    // 6. El Niño heat clusters, plume rays & red telemetry vector beam
    const { plumeGeo, raysGeo } = buildHotspotPlume(regions, latestOni);
    const plumeMat = new THREE.PointsMaterial({
      size: 0.036,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    globeGroup.add(new THREE.Points(plumeGeo, plumeMat));

    const raysMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    });
    globeGroup.add(new THREE.LineSegments(raysGeo, raysMat));

    // Red vector beam from Niño 3.4 core out into orbital space (like ref red line)
    const n34Core = latLonToVec3(0, -140, GLOBE_RADIUS + 0.02);
    const n34BeamTip = n34Core
      .clone()
      .normalize()
      .multiplyScalar(GLOBE_RADIUS + 1.12)
      .add(new THREE.Vector3(0.18, 0.36, 0.08));
    const beamGeo = new THREE.BufferGeometry().setFromPoints([n34Core, n34BeamTip]);
    const beamMat = new THREE.LineBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.9 });
    globeGroup.add(new THREE.Line(beamGeo, beamMat));

    const tipMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.038, 0),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 })
    );
    tipMesh.position.copy(n34BeamTip);
    globeGroup.add(tipMesh);

    // 7. Interactive clickable hotspot markers
    const createdMarkers: Array<{ mesh: THREE.Mesh; ring: THREE.Mesh; region: EnsoRegionProfile }> = [];
    const hitGeo = new THREE.SphereGeometry(0.14, 14, 14);
    const dotGeo = new THREE.SphereGeometry(0.048, 16, 16);
    const ringGeo = new THREE.RingGeometry(0.068, 0.095, 24);

    regions.forEach((reg) => {
      const pos = latLonToVec3(reg.lat, reg.lon, GLOBE_RADIUS + 0.035);
      const isCool = reg.phase === "La Nina";
      const colorHex = reg.id === "nino34" ? 0xff3b30 : isCool ? 0x38bdf8 : 0xff9f1c;

      const hitMesh = new THREE.Mesh(
        hitGeo,
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
      );
      hitMesh.position.copy(pos);
      hitMesh.userData = { region: reg };
      globeGroup.add(hitMesh);

      const dotMesh = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: colorHex }));
      dotMesh.position.copy(pos);
      globeGroup.add(dotMesh);

      const ringMesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: colorHex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78,
        })
      );
      ringMesh.position.copy(pos);
      ringMesh.lookAt(pos.clone().multiplyScalar(2));
      globeGroup.add(ringMesh);

      createdMarkers.push({ mesh: hitMesh, ring: ringMesh, region: reg });
    });
    markerMeshesRef.current = createdMarkers;

    // Raycaster for hover + click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const handlePointerMove = (ev: PointerEvent) => {
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(
        createdMarkers.map((m) => m.mesh),
        false
      );
      if (hits.length > 0) {
        const reg = hits[0].object.userData.region as EnsoRegionProfile;
        renderer.domElement.style.cursor = "pointer";
        setHoveredRegion(reg);
      } else {
        renderer.domElement.style.cursor = "grab";
        setHoveredRegion(null);
      }
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 6) return; // Ignore drag release
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(
        createdMarkers.map((m) => m.mesh),
        false
      );
      if (hits.length > 0) {
        const reg = hits[0].object.userData.region as EnsoRegionProfile;
        onSelectRef.current(reg);
      }
    };

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);

    // ResizeObserver for crisp responsiveness
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Animation loop (~60fps)
    let rafId = 0;
    let lastTime = performance.now();
    let frameCount = 0;
    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Smooth focus camera transition when a region is clicked
      if (targetCameraPosRef.current) {
        // Transform target vector from globeGroup local space into world space
        const worldTarget = targetCameraPosRef.current
          .clone()
          .applyQuaternion(globeGroup.quaternion);
        camera.position.lerp(worldTarget, 0.085);
        if (camera.position.distanceTo(worldTarget) < 0.04) {
          targetCameraPosRef.current = null;
        }
      } else if (now > autoRotateResumeAtRef.current) {
        globeGroup.rotation.y += 0.095 * dt;
      }

      orbitLine.rotation.y -= 0.04 * dt;

      // Pulse marker rings
      const pulse = 1 + 0.25 * Math.sin(now * 0.004);
      createdMarkers.forEach(({ ring }, idx) => {
        const p = idx % 2 === 0 ? pulse : 1.3 - (pulse - 1);
        ring.scale.set(p, p, 1);
      });

      controls.update();
      renderer.render(scene, camera);

      frameCount++;
      if (frameCount % 15 === 0) {
        const localCam = camera.position
          .clone()
          .applyQuaternion(globeGroup.quaternion.clone().invert());
        const { lat, lon } = vec3ToLatLon(localCam);
        const ns = lat >= 0 ? "N" : "S";
        const ew = lon >= 0 ? "E" : "W";
        setCameraCoord(`${Math.abs(lat).toFixed(1)}°${ns}, ${Math.abs(lon).toFixed(1)}°${ew}`);
      }

      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      controls.dispose();
      landGeo.dispose();
      landMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      rimGeo.dispose();
      rimMat.dispose();
      plumeGeo.dispose();
      plumeMat.dispose();
      raysGeo.dispose();
      raysMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      orbitGeo.dispose();
      orbitMat.dispose();
      hitGeo.dispose();
      dotGeo.dispose();
      ringGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [regions, latestOni]);

  return (
    <div className="relative w-full h-full min-h-[360px] lg:min-h-0 flex flex-col justify-between overflow-hidden">
      {/* Top-Left Stacked Telemetry Codes + Barcode Ticks (matching reference) */}
      <div className="pointer-events-none absolute top-2 left-2 z-10 space-y-1">
        <div className="font-mono text-[11px] leading-tight text-[#D1D5DB] tracking-wider">
          <p>&lt;GRIM-ONI-{latestMonth.slice(0, 7)}&gt;....</p>
          <p>&lt;PAC-NINO34-CORE&gt;....</p>
          <p>&lt;LIVE-TELEMETRY-SCAN&gt;....</p>
        </div>
        {/* Micro barcode ticks */}
        <div className="flex items-end gap-[3px] pt-1 opacity-75">
          {[10, 6, 12, 5, 9, 13, 6, 11, 7, 12, 8, 5, 10, 12].map((h, i) => (
            <span key={i} className="w-[1.5px] bg-[#9CA3AF]" style={{ height: `${h}px` }} />
          ))}
        </div>
        <div className="pt-1 font-mono text-[10px] text-[#7E8691] space-y-0.5">
          <p>
            SCAN SOURCE:{" "}
            <span className={dataSource === "live_noaa" ? "text-[#34D399]" : "text-[#FFB703]"}>
              {dataSource === "live_noaa" ? "LIVE NOAA CPC/PSL" : "LOCAL FALLBACK CSV"}
            </span>
          </p>
          <p>CAM NADIR: {cameraCoord}</p>
          <p>ACTIVE NODES: {regions.length} REGIONS</p>
        </div>
      </div>

      {/* Top-Right 2-Row Region Code Legend (matching reference colored squares) */}
      <div className="pointer-events-auto absolute top-2 right-2 z-10 hidden sm:grid grid-cols-5 gap-x-3 gap-y-1 font-mono text-[10px] text-[#CBD5E1]">
        {regions.slice(0, 8).map((r, i) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onSelectRegion(r)}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors text-left"
          >
            <span
              className="h-2 w-2 shrink-0"
              style={{
                backgroundColor:
                  i === 0
                    ? "#F4F6F8"
                    : i === 1
                    ? "#FF3B30"
                    : i === 2
                    ? "#FF9F1C"
                    : i === 3
                    ? "#34D399"
                    : i === 4
                    ? "#38BDF8"
                    : "#FFB703",
              }}
            />
            <span>{r.code.split("-")[0]}</span>
          </button>
        ))}
      </div>

      {/* Three.js Canvas Mount */}
      <div ref={mountRef} className="w-full h-full flex-1 min-h-[360px] lg:min-h-0" />

      {/* Hover Tooltip */}
      {hoveredRegion && !selectedRegion && (
        <div className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-20 border border-[#FF9F1C]/60 bg-[#080A0D]/95 px-3 py-1.5 font-mono text-[11px] text-[#F4F6F8] whitespace-nowrap shadow-lg">
          <span className="text-[#FF9F1C] font-bold">{hoveredRegion.name}</span> •{" "}
          {hoveredRegion.coord_label} • SST {hoveredRegion.local_sst_c >= 0 ? "+" : ""}
          {hoveredRegion.local_sst_c.toFixed(2)}°C (Click to inspect)
        </div>
      )}

      {/* Subtle Bottom Helper Tag */}
      <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-2 font-mono text-[10px] text-[#7E8691]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#FF9F1C] animate-pulse" />
        <span>DRAG TO ORBIT • SCROLL TO ZOOM • CLICK ANY HOTSPOT FOR IMPACT TELEMETRY</span>
      </div>
    </div>
  );
});
