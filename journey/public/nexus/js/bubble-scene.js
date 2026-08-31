/* Nexus — 3D Bubble Scene (VisionOS-style app icons)
 * Three.js + RoomEnvironment for glass material reflections.
 * 8 Bubbles arranged in a curved 4×2 grid like visionOS app icons.
 * Drag to rotate · Auto-rotate when idle · Click to navigate
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * @param {HTMLElement} container
 * @param {Array} bubbles — [{ id, type:'fixed'|'dynamic', label, icon?, articleCount|count, href, accent, surface }]
 * @returns {{ destroy(): void, setHover(idx:number|null): void }}
 */
export function createBubbleScene(container, bubbles) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = window.matchMedia('(max-width: 720px)').matches;

  const width = container.clientWidth;
  const height = container.clientHeight || (isMobile ? 380 : 540);

  // ── Scene ──
  const scene = new THREE.Scene();

  // ── Camera ──
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
  // Mobile: 2x4 grid (taller), camera further back to fit all 4 rows
  // Desktop: 4x2 grid (wider), camera at center
  if (isMobile) {
    camera.position.set(0, 0, 12.5);
  } else {
    camera.position.set(0, 0.4, 10.5);
  }
  camera.lookAt(0, 0, 0);

  // ── WebGL renderer ──
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  // ── Environment (for glass reflections) ──
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;

  // ── CSS2D renderer (for HTML labels) ──
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(width, height);
  labelRenderer.domElement.style.position = 'absolute';
  labelRenderer.domElement.style.inset = '0';
  labelRenderer.domElement.style.pointerEvents = 'none';
  container.appendChild(labelRenderer.domElement);

  // ── Controls ──
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = Math.PI * 0.28;
  controls.maxPolarAngle = Math.PI * 0.58;
  controls.minAzimuthAngle = -Math.PI * 0.45;
  controls.maxAzimuthAngle =  Math.PI * 0.45;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 0.4;
  controls.rotateSpeed = isMobile ? 0.6 : 0.4;

  // Stop auto-rotate only when user drags the background (not individual bubbles)
  const stopAuto = (e) => {
    // Only stop if the pointerdown is directly on the canvas, not bubbling from a mesh
    if (e.target === renderer.domElement) {
      controls.autoRotate = false;
    }
  };
  renderer.domElement.addEventListener('pointerdown', stopAuto);

  // ── Lights ──
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
  keyLight.position.set(3, 6, 4);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xa5c4ff, 0.6);
  fillLight.position.set(-4, 2, 3);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffd4e5, 0.4);
  rimLight.position.set(0, -2, -5);
  scene.add(rimLight);

  // ── Build bubbles ──
  // VisionOS-inspired staggered layout: each bubble at a slightly different
  // position, rotation, and depth — like floating app icons in space.
  // Mobile: 2×4 grid (narrower, taller) so all 8 fit in view.
  // Desktop: 4×2 grid (wider, like visionOS app row).
  const COLS = isMobile ? 2 : 4;
  const ROWS = isMobile ? 4 : 2;
  const SPACING_X = isMobile ? 1.55 : 1.85;
  const SPACING_Y = isMobile ? 1.95 : 2.20;
  const Z_CURVE = 0.65;

  // Per-slot stagger offsets (deterministic, looks organic)
  // Each entry: { dx, dy, dz, rotX, rotZ }
  // Designed so the layout looks hand-placed, not gridded.
  const STAGGER = [
    { dx:  0.08, dy:  0.18, dz:  0.20, rx:  0.06, rz:  0.05 },  // 0
    { dx: -0.12, dy: -0.10, dz: -0.15, rx: -0.08, rz: -0.07 },  // 1
    { dx:  0.18, dy:  0.08, dz:  0.30, rx:  0.04, rz:  0.09 },  // 2
    { dx: -0.06, dy: -0.20, dz:  0.05, rx: -0.05, rz: -0.04 },  // 3
    { dx: -0.10, dy:  0.05, dz: -0.10, rx:  0.07, rz:  0.06 },  // 4
    { dx:  0.14, dy: -0.15, dz:  0.22, rx: -0.06, rz: -0.08 },  // 5
    { dx: -0.18, dy:  0.20, dz:  0.10, rx:  0.05, rz:  0.04 },  // 6
    { dx:  0.06, dy: -0.08, dz: -0.18, rx: -0.07, rz:  0.07 },  // 7
  ];

  const items = [];
  bubbles.forEach((b, i) => {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const stagger = STAGGER[i] || { dx: 0, dy: 0, dz: 0, rx: 0, rz: 0 };
    const x = (col - (COLS - 1) / 2) * SPACING_X + stagger.dx;
    const y = ((ROWS - 1) / 2 - row) * SPACING_Y + stagger.dy;
    // Curve: edges slightly forward
    const t = (col - (COLS - 1) / 2) / ((COLS - 1) / 2);
    const z = -Z_CURVE * t * t + (row === 0 ? 0.0 : 0.2) + stagger.dz;

    // Group
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.x = stagger.rx;
    group.rotation.z = stagger.rz;

    // Material
    const colorHex = typeof b.accent === 'string' ? b.accent.replace('#', '') : '6ea8ff';
    const color = new THREE.Color(parseInt(colorHex, 16));
    const isDynamic = b.type === 'dynamic';

    // Claymorphism spheres: soft matte clay + clearcoat sheen (less glass)
    const mat = new THREE.MeshPhysicalMaterial({
      color,
      metalness: 0.0,
      roughness: isDynamic ? 0.28 : 0.22,
      transmission: 0.12,
      thickness: 0.6,
      ior: 1.35,
      attenuationColor: color,
      attenuationDistance: 2.2,
      clearcoat: 0.85,
      clearcoatRoughness: 0.22,
      sheen: 0.4,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: 0.85,
      transparent: true,
      opacity: 0.98,
      side: THREE.FrontSide,
    });

    const radius = isDynamic
      ? (isMobile ? 0.42 : 0.55)
      : (isMobile ? 0.55 : 0.7);
    const geo = new THREE.SphereGeometry(radius, 64, 64);
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);

    // Inner glow shell (for the soft halo inside)
    const glowGeo = new THREE.SphereGeometry(radius * 0.95, 32, 32);
    const glowMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.10,
      side: THREE.BackSide,
    });
    const glow = new THREE.Mesh(glowGeo, glowMat);
    group.add(glow);

    // Soft colored clay glow rim
    const rimGeo = new THREE.SphereGeometry(radius * 1.12, 32, 32);
    const rimMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.22,
      side: THREE.BackSide,
    });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    group.add(rim);

    // Soft clay drop shadow (colored, diffuse)
    const shadowGeo = new THREE.CircleGeometry(radius * 1.05, 32);
    const shadowMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.28,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -radius - 0.08;
    group.add(shadow);

    scene.add(group);

    // ── HTML label (CSS2D) ──
    // On touch devices labels are always visible.
    // On desktop labels are hidden by default, only shown on hover (like visionOS).
    const label = buildLabel(b, colorHex, isMobile);
    const labelObj = new CSS2DObject(label);
    labelObj.position.set(0, -radius - 0.50, 0);
    group.add(labelObj);
    if (!isMobile && !('ontouchstart' in window)) {
      label.classList.add('is-hidden');
    }

    // ── Click + hover (on label) ──
    const domEl = label;
    domEl.style.cursor = 'pointer';
    domEl.style.pointerEvents = 'auto';
    domEl.addEventListener('click', (e) => {
      e.stopPropagation();
      domEl.classList.add('is-active');
      setTimeout(() => domEl.classList.remove('is-active'), 350);
      // Navigate
      if (b.href) window.location.href = b.href;
    });
    // Hover on label keeps the label visible (even when mouse moves onto it)
    domEl.addEventListener('pointerenter', () => setHover(i, true));
    domEl.addEventListener('pointerleave', () => {
      // Small delay to allow moving to another bubble
      setTimeout(() => {
        if (hoveredIdx === i) setHover(-1, false);
      }, 80);
    });

    // Pointer-down on the 3D mesh to start individual rotation
    let rotStart = null;
    let rotPointer = null;
    mesh.userData = { idx: i, href: b.href };
    mesh.cursor = 'pointer';
    mesh.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      rotStart = { x: e.clientX, y: e.clientY };
      rotPointer = i;
      controls.autoRotate = false;
      window.addEventListener('pointermove', onRotMove);
      window.addEventListener('pointerup', onRotUp, { once: true });
    });
    function onRotMove(ev) {
      if (rotPointer == null) return;
      const dx = ev.clientX - rotStart.x;
      items[rotPointer].group.rotation.y += dx * 0.01;
      rotStart.x = ev.clientX;
    }
    function onRotUp() {
      window.removeEventListener('pointermove', onRotMove);
      rotPointer = null;
    }

    items.push({
      group, mesh, mat, glow, rim, shadow, label, b,
      baseY: y, baseX: x, baseZ: z, baseRotX: stagger.rx, baseRotZ: stagger.rz,
      idx: i, spinDir: (i % 2 === 0 ? 1 : -1) * (0.15 + Math.random() * 0.1),
    });
  });

  // ── Hover state ──
  let hoveredIdx = -1;
  function setHover(idx, on) {
    // First, hide all labels
    items.forEach((it) => it.label.classList.add('is-hidden'));
    if (idx < 0 || idx >= items.length) {
      hoveredIdx = -1;
      return;
    }
    const it = items[idx];
    it.label.classList.remove('is-hidden');
    it.label.classList.toggle('is-hovered', on);
    hoveredIdx = on ? idx : -1;
  }

  // ── Raycaster for clicking the spheres ──
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function onPointerMove(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const meshes = items.map((it) => it.mesh);
    const hits = raycaster.intersectObjects(meshes);
    if (hits.length) {
      const idx = hits[0].object.userData.idx;
      if (hoveredIdx !== idx) {
        setHover(idx, true);
      }
      renderer.domElement.style.cursor = 'pointer';
    } else {
      // Only clear hover if we're not currently over a label
      const overLabel = e.target.closest && e.target.closest('.bubble3d-label');
      if (!overLabel && hoveredIdx >= 0) {
        setHover(-1, false);
      }
      renderer.domElement.style.cursor = 'grab';
    }
  }
  function onClick(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const meshes = items.map((it) => it.mesh);
    const hits = raycaster.intersectObjects(meshes);
    if (hits.length) {
      const href = hits[0].object.userData.href;
      if (href) window.location.href = href;
    }
  }
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('click', onClick);
  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.style.touchAction = 'pan-y';

  // ── Animation loop ──
  const clock = new THREE.Clock();
  let animId;
  function animate() {
    animId = requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    items.forEach((it, i) => {
      const isHovered = it.idx === hoveredIdx;
      const targetScale = isHovered ? 1.14 : 1.0;
      // Idle float — each bubble floats on its own phase
      const floatAmp = isHovered ? 0 : 0.05;
      const float = Math.sin(t * 0.7 + i * 0.9) * floatAmp;
      const current = it.group.scale.x;
      const next = current + (targetScale - current) * 0.12;
      it.group.scale.setScalar(next);
      it.group.position.y = it.baseY + float + (isHovered ? 0.14 : 0);

      // Individual auto-rotation (only when not being dragged)
      if (it.idx !== hoveredIdx) {
        it.mesh.rotation.y += it.spinDir * 0.003;
      }

      // Subtle idle wobble
      it.group.rotation.x = it.baseRotX + Math.sin(t * 0.4 + i * 0.6) * 0.02;
      it.group.rotation.z = it.baseRotZ + Math.cos(t * 0.5 + i * 0.8) * 0.015;

      // Glow pulse
      it.glow.material.opacity = (isHovered ? 0.24 : 0.10) + Math.sin(t * 1.2 + i) * 0.04;
      it.rim.material.opacity = (isHovered ? 0.34 : 0.18) + Math.sin(t * 1.0 + i + 0.5) * 0.05;
      it.shadow.material.opacity = isHovered ? 0.35 : 0.25;
    });

    controls.update();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }
  animate();

  // ── Resize ──
  let resizeRaf = 0;
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      const w = container.clientWidth;
      const h = container.clientHeight || (isMobile ? 380 : 540);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      labelRenderer.setSize(w, h);
    });
  });
  ro.observe(container);

  // Also handle window resize (for initial setup when container has no height yet)
  setTimeout(() => {
    const w = container.clientWidth;
    const h = container.clientHeight || (isMobile ? 380 : 540);
    if (h > 0) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      labelRenderer.setSize(w, h);
    }
  }, 100);

  return {
    destroy() {
      cancelAnimationFrame(animId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      renderer.domElement.removeEventListener('pointerdown', stopAuto);
      renderer.domElement.removeEventListener('wheel', stopAuto);
      controls.dispose();
      renderer.dispose();
      pmrem.dispose();
      items.forEach((it) => {
        it.mesh.geometry.dispose();
        it.glow.geometry.dispose();
        it.rim.geometry.dispose();
        it.shadow.geometry.dispose();
        it.mat.dispose();
        it.glow.material.dispose();
        it.rim.material.dispose();
        it.shadow.material.dispose();
      });
      container.innerHTML = '';
    },
  };
}

function buildLabel(b, colorHex, compact = false) {
  const div = document.createElement('a');
  div.className = 'bubble3d-label' + (b.type === 'dynamic' ? ' is-dynamic' : ' is-fixed') + (compact ? ' is-compact' : '');
  div.href = b.href || '#';
  const isFixed = b.type === 'fixed';
  const badge = (b.articleCount || b.count)
    ? `<span class="bubble3d-badge">${b.articleCount || b.count}</span>` : '';
  const trend = !isFixed ? `<span class="bubble3d-trend"><i class="ti ti-trending-up"></i></span>` : '';
  const icon = isFixed && b.icon ? `<span class="bubble3d-icon"><i class="ti ${b.icon}"></i></span>` : '';
  const label = (b.label || b.hashtag || 'Thema');
  const sub = isFixed ? 'Überthema' : (b.cluster || 'Trend');
  div.innerHTML = `
    <span class="bubble3d-name">${icon}<span>${escapeText(label)}</span></span>
    <span class="bubble3d-sub">${escapeText(sub)}</span>
    ${badge}
    ${trend}
  `;
  div.style.setProperty('--accent', '#' + colorHex);
  return div;
}

function escapeText(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
