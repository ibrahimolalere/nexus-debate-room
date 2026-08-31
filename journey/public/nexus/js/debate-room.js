/**
 * Nexus Debattenraum
 *
 * Tunnel: particle cylinder you fly through (story immersion)
 * Insights: glass cards orbit around the user in 3D (projected to screen)
 * Room: vr_round_art_gallery.glb · PointerLock · WASD
 */
(function () {
  const params = new URLSearchParams(location.search);
  const category = params.get('category') || params.get('title') || 'Debatte';
  const tagId = params.get('tagId') || params.get('id') || '';
  const title = params.get('title') || category;

  const $ = (id) => document.getElementById(id);
  const els = {
    canvas: $('stageCanvas'),
    tunnelHud: $('tunnelHud'),
    tunnelAtm: $('tunnelAtmosphere'),
    lightPull: $('lightPull'),
    insightField: $('insightField'),
    progress: $('hudProgress'),
    hint: $('drHint'),
    skip: $('skipTunnel'),
    fume: $('portalTransition'),
    roomChrome: $('roomChrome'),
    blocker: $('drBlocker'),
    startBtn: $('drStartBtn'),
    exitBtn: $('drExitBtn'),
    touch: $('touchControls'),
  };

  if ($('drCategory')) $('drCategory').textContent = category;
  if ($('drRoomCat')) $('drRoomCat').textContent = category;
  if ($('drSubtitle')) {
    $('drSubtitle').textContent = 'Du wirst in die Story gezogen — Erkenntnisse um dich herum.';
  }
  document.title = `Debatte — ${category}`;

  const MODEL_URL = '/nexus/assets/models/vr_round_art_gallery.glb';
  const EYE = 1.65;
  /** Walk radius inside the round gallery (updated after model load) */
  let roomWalkRadius = 10;

  const NX = {
    page: 0x05060f,
    accent: 0x219bef,
    accentSoft: 0x6bc4f5,
    secondary: 0x9b8af5,
    tertiary: 0xf472b6,
    lavender: 0xc4b5fd,
  };

  // ═══════════════════════════════════════
  // Story insights (content from session)
  // ═══════════════════════════════════════
  function loadTunnelTexts() {
    try {
      const raw = sessionStorage.getItem('nexus-tunnel-scroll');
      if (raw) {
        const data = JSON.parse(raw);
        if (Array.isArray(data.texts) && data.texts.length) {
          const age = Date.now() - (data.at || 0);
          if (age < 1000 * 60 * 90) {
            return data.texts
              .map((t) => ({
                label: String(t.label || '').trim() || 'Erkenntnis',
                text: String(t.text || '').trim(),
              }))
              .filter((t) => t.text.length >= 12)
              .slice(0, 12);
          }
        }
      }
    } catch (_) { /* ignore */ }
    return [
      { label: 'Thema', text: title || category },
      { label: 'Kontext', text: 'Mehrere Perspektiven und belegte Fakten prägen dieses Thema.' },
      { label: 'Debatte', text: 'Was bedeutet das für die Debatte?' },
    ];
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const tunnelTexts = loadTunnelTexts();

  // ═══════════════════════════════════════
  // Renderer
  // ═══════════════════════════════════════
  const renderer = new THREE.WebGLRenderer({
    canvas: els.canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.setClearColor(NX.page, 1);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;

  let phase = 'tunnel';
  let tunnelProgress = 0;
  let tunnelDone = false;
  const clock = new THREE.Clock();

  // ═══════════════════════════════════════
  // PARTICLE TUNNEL — cylinder walls + rush
  // ═══════════════════════════════════════
  const tunnelScene = new THREE.Scene();
  tunnelScene.background = new THREE.Color(NX.page);
  tunnelScene.fog = new THREE.FogExp2(NX.page, 0.038);

  const tunnelCam = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.04, 160);
  tunnelCam.position.set(0, 0, 0);

  tunnelScene.add(new THREE.AmbientLight(0x10182a, 0.4));
  const lightCore = new THREE.PointLight(NX.accent, 1.35, 60, 2);
  lightCore.position.set(0, 0, -6);
  tunnelScene.add(lightCore);
  const lightViolet = new THREE.PointLight(NX.secondary, 0.9, 60, 2);
  lightViolet.position.set(0, 0, -20);
  tunnelScene.add(lightViolet);
  const lightPink = new THREE.PointLight(NX.tertiary, 0.4, 45, 2);
  lightPink.position.set(0, 0, -36);
  tunnelScene.add(lightPink);

  const TUNNEL_LEN = 55;
  const WALL_R = 2.15;

  /**
   * Soft round glow sprite (canvas → texture).
   * Default Three.js points are square; this makes orbs feel real.
   */
  function makeSoftCircleTexture(size, soft) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(
      size / 2, size / 2, 0,
      size / 2, size / 2, size / 2
    );
    if (soft) {
      // Soft luminous orb
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.42, 'rgba(255,255,255,0.35)');
      g.addColorStop(0.7, 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      // Crisp round core with soft rim
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.28, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.4)');
      g.addColorStop(0.82, 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    if (renderer.capabilities && renderer.capabilities.getMaxAnisotropy) {
      tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    }
    return tex;
  }

  const texSoft = makeSoftCircleTexture(128, true);
  const texHard = makeSoftCircleTexture(64, false);
  const texSpark = makeSoftCircleTexture(48, false);

  function makePointsMat(color, size, opacity, map, extra) {
    return new THREE.PointsMaterial({
      color,
      size,
      map: map || texSoft,
      alphaMap: map || texSoft,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      ...(extra || {}),
    });
  }

  /** Build a cylindrical particle shell — the tunnel itself */
  function makeCylinderParticles(opts) {
    const {
      count, rMin, rMax, size, opacity, color,
      map, zMin = -TUNNEL_LEN, zMax = 2,
    } = opts;
    const pos = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const angles = new Float32Array(count);
    const radii = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rMin + Math.random() * (rMax - rMin);
      angles[i] = a;
      radii[i] = r;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.sin(a) * r;
      pos[i * 3 + 2] = zMin + Math.random() * (zMax - zMin);
      speeds[i] = 0.55 + Math.random() * 1.9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(
      geo,
      makePointsMat(color, size, opacity, map || texSoft)
    );
    tunnelScene.add(pts);
    return { pts, speeds, angles, radii, rMin, rMax, zMin, zMax, count };
  }

  // Wall orbs — larger, soft, round (main tunnel body)
  const wall = makeCylinderParticles({
    count: 2800,
    rMin: WALL_R * 0.9,
    rMax: WALL_R * 1.14,
    size: 0.095,
    opacity: 0.62,
    color: NX.accent,
    map: texSoft,
  });

  // Violet outer haze orbs
  const wall2 = makeCylinderParticles({
    count: 1600,
    rMin: WALL_R * 1.02,
    rMax: WALL_R * 1.32,
    size: 0.12,
    opacity: 0.38,
    color: NX.secondary,
    map: texSoft,
  });

  // Bright core orbs on wall (more "real" highlights)
  const wallCore = makeCylinderParticles({
    count: 900,
    rMin: WALL_R * 0.88,
    rMax: WALL_R * 1.05,
    size: 0.055,
    opacity: 0.7,
    color: NX.accentSoft,
    map: texHard,
  });

  // Streaks — medium round sparks rushing past
  const streaks = makeCylinderParticles({
    count: 700,
    rMin: WALL_R * 0.55,
    rMax: WALL_R * 0.92,
    size: 0.048,
    opacity: 0.55,
    color: 0xd6efff,
    map: texSpark,
  });

  // Soft floating dust inside the tube
  const dust = makeCylinderParticles({
    count: 1000,
    rMin: 0.2,
    rMax: WALL_R * 0.6,
    size: 0.04,
    opacity: 0.28,
    color: 0xb8daf0,
    map: texSoft,
  });

  // Ring bands — soft glowing circular beads
  const ringBands = [];
  {
    const RING_N = 12;
    for (let r = 0; r < RING_N; r++) {
      const z0 = -2 - r * (TUNNEL_LEN / RING_N);
      const N = 96;
      const pos = new Float32Array(N * 3);
      const baseA = Math.random() * Math.PI * 2;
      for (let i = 0; i < N; i++) {
        const a = baseA + (i / N) * Math.PI * 2;
        const rad = WALL_R * (0.95 + (i % 3) * 0.025);
        pos[i * 3] = Math.cos(a) * rad;
        pos[i * 3 + 1] = Math.sin(a) * rad;
        pos[i * 3 + 2] = z0 + (Math.random() - 0.5) * 0.1;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const t = r / RING_N;
      const col = new THREE.Color(NX.accent).lerp(new THREE.Color(NX.secondary), t);
      const mesh = new THREE.Points(
        geo,
        makePointsMat(col, 0.085, 0.5, texSoft)
      );
      tunnelScene.add(mesh);
      ringBands.push({ mesh, z0, N });
    }
  }

  // ── Pull-in light: vanishing-point bloom + light cones ──
  const endLight = new THREE.PointLight(NX.accentSoft, 0.8, 55, 2);
  endLight.position.set(0, 0, -TUNNEL_LEN + 2);
  tunnelScene.add(endLight);

  // Multi-layer soft glow at tunnel exit (draws the eye)
  const endGlowGroup = new THREE.Group();
  endGlowGroup.position.set(0, 0, -TUNNEL_LEN + 2);
  tunnelScene.add(endGlowGroup);

  function makeGlowSprite(color, scale, opacity) {
    const mat = new THREE.SpriteMaterial({
      map: texSoft,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(scale, scale, 1);
    return spr;
  }

  const endCore = makeGlowSprite(0xffffff, 1.4, 0.35);
  const endSky = makeGlowSprite(NX.accentSoft, 4.2, 0.28);
  const endViolet = makeGlowSprite(NX.secondary, 7.5, 0.16);
  const endPink = makeGlowSprite(NX.tertiary, 10, 0.08);
  endGlowGroup.add(endCore, endSky, endViolet, endPink);

  // Light discs along the axis — faux volumetric beams toward the exit
  const lightDiscs = [];
  {
    const DISC_N = 10;
    for (let i = 0; i < DISC_N; i++) {
      const t = (i + 1) / (DISC_N + 1);
      const z = -t * (TUNNEL_LEN * 0.92);
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.15 + t * 0.55, 48),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(NX.accentSoft).lerp(new THREE.Color(NX.secondary), t),
          transparent: true,
          opacity: 0.04 + (1 - t) * 0.05,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      disc.position.set(0, 0, z);
      tunnelScene.add(disc);
      lightDiscs.push({ disc, t, baseZ: z });
    }
  }

  // Pull light that sits just ahead of the camera (tunnel of light)
  const pullLight = new THREE.PointLight(NX.accentSoft, 1.4, 18, 2);
  pullLight.position.set(0, 0, -4);
  tunnelScene.add(pullLight);

  const pullSprite = makeGlowSprite(NX.accentSoft, 2.8, 0.18);
  pullSprite.position.set(0, 0, -5);
  tunnelScene.add(pullSprite);

  // Soft radial haze sprite in front of cam (atmosphere in FOV)
  const hazeSprite = makeGlowSprite(0x6bc4f5, 12, 0.06);
  hazeSprite.position.set(0, 0, -10);
  tunnelScene.add(hazeSprite);

  function advanceCylinder(layer, dt, speedMul) {
    const arr = layer.pts.geometry.attributes.position.array;
    const { speeds, angles, radii, count, zMin, zMax } = layer;
    const mul = speedMul || 1;
    for (let i = 0; i < count; i++) {
      // Flow toward + past camera (along +Z relative to travel into -Z)
      arr[i * 3 + 2] += speeds[i] * dt * mul * 2.4;
      if (arr[i * 3 + 2] > zMax) {
        arr[i * 3 + 2] = zMin + Math.random() * 3;
        const a = Math.random() * Math.PI * 2;
        const r = layer.rMin + Math.random() * (layer.rMax - layer.rMin);
        angles[i] = a;
        radii[i] = r;
        arr[i * 3] = Math.cos(a) * r;
        arr[i * 3 + 1] = Math.sin(a) * r;
      } else {
        // Slow spiral on walls for living tunnel feel
        angles[i] += dt * 0.08 * (i % 2 === 0 ? 1 : -1);
        const r = radii[i];
        arr[i * 3] = Math.cos(angles[i]) * r;
        arr[i * 3 + 1] = Math.sin(angles[i]) * r;
      }
    }
    layer.pts.geometry.attributes.position.needsUpdate = true;
  }

  function updateRingBands(camZ, t) {
    ringBands.forEach((band, i) => {
      const dz = Math.abs(band.z0 - camZ);
      const near = Math.max(0, 1 - dz / 14);
      band.mesh.material.opacity = 0.14 + near * 0.5;
      const s = 1 + Math.sin(t * 1.4 + i * 0.6) * 0.02;
      band.mesh.scale.set(s, s, 1);
    });
  }

  function updateLightPull(camZ, p, t) {
    // Light always sits ahead — vanishing point that draws you in
    const ahead = camZ - 6 - p * 2;
    pullLight.position.set(0, 0.05 * Math.sin(t * 1.2), ahead);
    pullLight.intensity = 1.2 + p * 2.2 + Math.sin(t * 2.5) * 0.15;

    pullSprite.position.set(0, 0, camZ - 5.5);
    const pullPulse = 0.14 + p * 0.22 + Math.sin(t * 2.2) * 0.04;
    pullSprite.material.opacity = pullPulse;
    const ps = 2.2 + p * 2.5 + Math.sin(t * 1.8) * 0.2;
    pullSprite.scale.set(ps, ps, 1);

    hazeSprite.position.set(0, 0, camZ - 9);
    hazeSprite.material.opacity = 0.05 + p * 0.08;
    hazeSprite.scale.set(10 + p * 6, 10 + p * 6, 1);

    // Light discs brighten when near camera, recede into depth
    lightDiscs.forEach((item, i) => {
      const dz = Math.abs(item.baseZ - camZ);
      const near = Math.max(0, 1 - dz / 16);
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 + i * 0.7);
      item.disc.material.opacity = (0.03 + near * 0.12) * (0.7 + pulse * 0.3);
      const sc = 1 + near * 0.35 + Math.sin(t * 1.2 + i) * 0.03;
      item.disc.scale.setScalar(sc);
    });

    // Exit bloom grows as you approach
    const bloom = Math.pow(Math.max(0, p - 0.4) / 0.6, 1.15);
    endLight.intensity = 0.6 + bloom * 6.5;
    endCore.material.opacity = 0.2 + bloom * 0.55;
    endSky.material.opacity = 0.18 + bloom * 0.45;
    endViolet.material.opacity = 0.1 + bloom * 0.28;
    endPink.material.opacity = 0.05 + bloom * 0.16;
    const eg = 1 + bloom * 1.8 + Math.sin(t * 1.5) * 0.05;
    endCore.scale.setScalar(1.2 * eg);
    endSky.scale.set(4 * eg, 4 * eg, 1);
    endViolet.scale.set(7 * eg, 7 * eg, 1);
    endPink.scale.set(10 * eg, 10 * eg, 1);
  }

  // ═══════════════════════════════════════
  // Insights around the user (3D world → screen)
  // ═══════════════════════════════════════
  /**
   * Each insight sits on the tunnel wall at a fixed world-Z and angle.
   * As the camera flies forward, cards pass beside / around the user.
   */
  const insightNodes = [];
  const _proj = new THREE.Vector3();

  function buildInsights() {
    if (!els.insightField) return;
    els.insightField.innerHTML = '';
    insightNodes.length = 0;

    const n = tunnelTexts.length;
    tunnelTexts.forEach((item, i) => {
      // Place along tunnel depth; stagger angles so they surround the path
      // Prefer side / lower angles — avoid pure top-center "floating HUD"
      const baseAngle = (i / Math.max(1, n)) * Math.PI * 2;
      // Bias: sides and slightly below eye level
      const angle = baseAngle + (i % 2 === 0 ? 0.35 : -0.35) + Math.PI * 0.15;
      const depthT = (i + 0.5) / Math.max(1, n);
      const z = -2.5 - depthT * (TUNNEL_LEN * 0.78);
      const r = WALL_R * 0.78;

      const el = document.createElement('div');
      el.className = 'insight-card';
      el.innerHTML =
        `<span class="ic-label">${escapeHtml(item.label)}</span>` +
        `<span class="ic-text">${escapeHtml(item.text)}</span>`;
      els.insightField.appendChild(el);

      insightNodes.push({
        el,
        angle,
        r,
        z,
        label: item.label,
        // slight vertical offset so cards sit "around" not only on equator
        yBias: Math.sin(i * 1.7) * 0.35 - 0.15,
      });
    });
  }

  function projectInsights(camZ) {
    if (!insightNodes.length) return;
    const w = innerWidth;
    const h = innerHeight;
    let nearest = -1;
    let nearestD = 1e9;

    for (let i = 0; i < insightNodes.length; i++) {
      const node = insightNodes[i];
      // World position on cylinder wall around tunnel axis
      const x = Math.cos(node.angle) * node.r;
      const y = Math.sin(node.angle) * node.r * 0.72 + node.yBias;
      const z = node.z;

      _proj.set(x, y, z);
      _proj.project(tunnelCam);

      const behind = _proj.z > 1 || _proj.z < -1;
      const sx = (_proj.x * 0.5 + 0.5) * w;
      const sy = (-_proj.y * 0.5 + 0.5) * h;

      // Distance along tunnel from camera
      const dz = z - camZ; // negative when ahead
      const dist = Math.abs(dz);

      // Visible when ahead or just passing (around user)
      // Show when in front and near, or slightly behind while passing
      const inFront = dz < 0.8 && dz > -18;
      const onScreen =
        sx > -80 && sx < w + 80 && sy > h * 0.12 && sy < h * 0.88;

      if (behind || !inFront || !onScreen) {
        node.el.classList.remove('is-visible', 'is-near');
        continue;
      }

      // Closer = larger; peak when just beside user (dz ~ -1..-4)
      const nearFactor = 1 - Math.min(1, Math.abs(dz + 3) / 12);
      const sc = 0.55 + nearFactor * 0.55;
      const op = Math.max(0.15, Math.min(0.95, 0.25 + nearFactor * 0.75));

      // Keep cards mid-screen / sides — not floating high above
      const biasY = Math.min(h * 0.1, Math.max(0, (h * 0.48 - sy) * 0.22));

      node.el.style.transform =
        `translate3d(${sx}px, ${sy + biasY}px, 0) translate(-50%, -50%) scale(${sc})`;
      node.el.style.setProperty('--op', String(op));
      node.el.style.setProperty('--sc', String(sc));
      node.el.classList.add('is-visible');
      node.el.classList.toggle('is-near', nearFactor > 0.55);

      if (dist < nearestD && nearFactor > 0.3) {
        nearestD = dist;
        nearest = i;
      }
    }
    return nearest;
  }

  buildInsights();

  function updateTunnelCamera(p) {
    // Fly deep into particle tunnel
    const camZ = -p * (TUNNEL_LEN * 0.88);
    const t = clock.getElapsedTime();
    // Subtle sway — you're inside a living tube
    const sway = (1 - p * 0.7) * 0.08;
    tunnelCam.position.set(
      Math.sin(t * 0.4) * sway,
      Math.cos(t * 0.32) * sway * 0.55,
      camZ
    );
    tunnelCam.lookAt(
      Math.sin(t * 0.25) * sway * 0.3,
      Math.cos(t * 0.2) * sway * 0.2,
      camZ - 8
    );
    // FOV widens as you rush forward
    tunnelCam.fov = 64 + p * 12;
    tunnelCam.updateProjectionMatrix();

    // Brand lights follow the path
    lightCore.position.set(0, 0, camZ - 5);
    lightViolet.position.set(0, 0, camZ - 16);
    lightPink.position.set(0, 0, camZ - 28);

    const bloom = Math.pow(Math.max(0, p - 0.45) / 0.55, 1.2);
    lightCore.intensity = 1.15 + bloom * 1.6;
    lightViolet.intensity = 0.8 + bloom * 1.1;

    // Fog warms / brightens toward exit — light tunnel pull
    const fogCol = new THREE.Color(NX.page).lerp(new THREE.Color(0xc5e4f8), bloom * 0.78);
    tunnelScene.fog.color.copy(fogCol);
    tunnelScene.background.copy(fogCol);
    tunnelScene.fog.density = 0.028 + bloom * 0.04;
    renderer.toneMappingExposure = 0.88 + bloom * 0.42 + Math.sin(t * 2) * 0.02 * (1 - bloom);

    updateLightPull(camZ, p, t);
    updateRingBands(camZ, t);

    if (els.tunnelAtm) {
      els.tunnelAtm.style.opacity = String(Math.max(0.15, 1 - bloom * 0.9));
    }
    // CSS center bloom — stronger as you rush deeper
    if (els.lightPull) {
      const pullOp = 0.28 + p * 0.55 + bloom * 0.25;
      els.lightPull.style.opacity = String(Math.min(0.95, pullOp));
    }
    if (els.insightField) {
      const fade = p > 0.86 ? 1 - (p - 0.86) / 0.14 : 1;
      els.insightField.style.opacity = String(Math.max(0, fade));
    }

    const nearest = projectInsights(camZ);
    return nearest;
  }

  let lastNearestInsight = -1;

  // ═══════════════════════════════════════
  // ROOM — VR Round Art Gallery
  // ═══════════════════════════════════════
  const roomScene = new THREE.Scene();
  roomScene.background = new THREE.Color(0xe8eef6);
  roomScene.fog = new THREE.Fog(0xe4eaf4, 18, 70);
  const roomCam = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.08, 200);
  roomCam.position.set(0, EYE, 0);

  let roomControls = null;
  let roomBuilt = false;
  const move = { f: false, b: false, l: false, r: false };
  const velocity = new THREE.Vector3();
  const direction = new THREE.Vector3();
  let prevTime = performance.now();
  /** Placeholder avatars group — repositioned after gallery loads */
  let avatarGroup = null;

  function buildRoom() {
    if (roomBuilt) return;
    roomBuilt = true;

    // Soft museum lighting
    roomScene.add(new THREE.AmbientLight(0xffffff, 0.48));
    roomScene.add(new THREE.HemisphereLight(0xf0f6ff, 0xc8c0b8, 0.65));
    const sun = new THREE.DirectionalLight(0xfff8f0, 0.85);
    sun.position.set(6, 16, 4);
    sun.castShadow = true;
    roomScene.add(sun);
    // Accent fill (design-system brand)
    const pl1 = new THREE.PointLight(NX.secondary, 0.35, 36);
    pl1.position.set(-5, 3.2, -3);
    roomScene.add(pl1);
    const pl2 = new THREE.PointLight(NX.accent, 0.32, 36);
    pl2.position.set(5, 3, 4);
    roomScene.add(pl2);
    const pl3 = new THREE.PointLight(0xffffff, 0.45, 28);
    pl3.position.set(0, 5, 0);
    roomScene.add(pl3);

    // Safety floor under gallery (hidden if model has floor)
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(28, 64),
      new THREE.MeshStandardMaterial({ color: 0xd4dae4, roughness: 0.9, metalness: 0.04 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    roomScene.add(floor);

    if (typeof THREE.PointerLockControls === 'function') {
      roomControls = new THREE.PointerLockControls(roomCam, document.body);
      roomScene.add(roomControls.getObject());
      roomControls.getObject().position.set(0, EYE, 0);
      roomControls.addEventListener('lock', () => els.blocker && els.blocker.classList.add('hidden'));
      roomControls.addEventListener('unlock', () => els.blocker && els.blocker.classList.remove('hidden'));
    }

    // Placeholder visitors around the gallery
    avatarGroup = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(0.58 + (i % 4) * 0.06, 0.38, 0.55),
        roughness: 0.5,
      });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.8, 10), mat);
      body.position.y = 0.7;
      g.add(body);
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0xffe0c8, roughness: 0.55 })
      );
      head.position.y = 1.28;
      g.add(head);
      g.position.set(Math.cos(a) * 6, 0, Math.sin(a) * 6);
      g.lookAt(0, 1, 0);
      avatarGroup.add(g);
    }
    roomScene.add(avatarGroup);

    new THREE.GLTFLoader().load(
      MODEL_URL,
      (gltf) => {
        const root = gltf.scene || gltf.scenes[0];
        root.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            // Keep gallery materials; slightly lift exposure on dark mats
            if (o.material && o.material.roughness != null) {
              o.material.roughness = Math.min(1, (o.material.roughness || 0.6) * 1.02);
            }
          }
        });

        // Fit round gallery to ~18m diameter walkable space
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const horiz = Math.max(size.x, size.z) || 1;
        const scale = 18 / horiz;
        root.scale.setScalar(scale);
        root.position.sub(center.multiplyScalar(scale));
        const box2 = new THREE.Box3().setFromObject(root);
        root.position.y -= box2.min.y;
        roomScene.add(root);

        // Walk bounds ~ inner radius of gallery
        const finalSize = box2.getSize(new THREE.Vector3());
        roomWalkRadius = Math.max(4, Math.min(finalSize.x, finalSize.z) * 0.38);

        // Spawn near center of the round room
        const spawn = roomControls ? roomControls.getObject() : roomCam;
        spawn.position.set(0, EYE, roomWalkRadius * 0.15);

        // Place visitors along a ring inside the walls
        if (avatarGroup) {
          const ringR = roomWalkRadius * 0.72;
          avatarGroup.children.forEach((g, i) => {
            const a = (i / avatarGroup.children.length) * Math.PI * 2;
            g.position.set(Math.cos(a) * ringR, 0, Math.sin(a) * ringR);
            g.lookAt(0, 1, 0);
          });
        }
      },
      undefined,
      (err) => {
        console.warn('[debate-room] gallery load failed', err);
        // Fallback ring if model missing
        const hub = new THREE.Mesh(
          new THREE.TorusGeometry(7, 0.22, 16, 64),
          new THREE.MeshStandardMaterial({ color: NX.secondary, metalness: 0.4, roughness: 0.4 })
        );
        hub.rotation.x = Math.PI / 2;
        hub.position.y = 0.3;
        roomScene.add(hub);
        roomWalkRadius = 8;
      }
    );
  }

  function enterRoomPhase() {
    phase = 'fume';
    if (els.tunnelHud) els.tunnelHud.classList.add('hidden');
    if (els.tunnelAtm) els.tunnelAtm.classList.add('hidden');
    if (els.lightPull) els.lightPull.classList.add('hidden');
    if (els.insightField) els.insightField.classList.add('hidden');
    if (els.fume) {
      els.fume.classList.remove('active');
      void els.fume.offsetWidth;
      els.fume.classList.add('active');
    }
    setTimeout(() => {
      phase = 'room';
      buildRoom();
      if (els.roomChrome) els.roomChrome.classList.add('visible');
      if (els.touch && matchMedia('(pointer: coarse)').matches) {
        els.touch.classList.add('visible');
      }
      renderer.toneMappingExposure = 1.08;
      renderer.setClearColor(0xeef2f8, 1);
    }, 420);
  }

  // ═══════════════════════════════════════
  // Input
  // ═══════════════════════════════════════
  function setProgressUI() {
    if (els.progress) els.progress.style.width = `${Math.round(tunnelProgress * 100)}%`;
    if (els.hint) {
      if (tunnelProgress < 0.12) {
        els.hint.textContent = 'Mausrad · Trackpad · Leertaste';
      } else if (tunnelProgress < 0.82) {
        const cur = lastNearestInsight >= 0 ? tunnelTexts[lastNearestInsight] : null;
        els.hint.textContent = cur
          ? `${cur.label} um dich herum`
          : 'Weiter in die Story…';
      } else {
        els.hint.textContent = 'Gleich: Debattenraum…';
      }
    }
  }

  function onWheel(e) {
    if (phase !== 'tunnel' || tunnelDone) return;
    e.preventDefault();
    const delta = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) / 850, 0.07);
    tunnelProgress = Math.max(0, Math.min(1, tunnelProgress + delta));
    setProgressUI();
    if (tunnelProgress >= 0.985 && !tunnelDone) {
      tunnelDone = true;
      enterRoomPhase();
    }
  }

  function onKeyDown(e) {
    if (phase === 'tunnel') {
      if (e.code === 'Space' || e.code === 'ArrowDown') {
        e.preventDefault();
        tunnelProgress = Math.min(1, tunnelProgress + 0.065);
        setProgressUI();
        if (tunnelProgress >= 0.985 && !tunnelDone) {
          tunnelDone = true;
          enterRoomPhase();
        }
      }
      return;
    }
    if (document.activeElement && /input|textarea/i.test(document.activeElement.tagName)) return;
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': move.f = true; break;
      case 'KeyS': case 'ArrowDown': move.b = true; break;
      case 'KeyA': case 'ArrowLeft': move.l = true; break;
      case 'KeyD': case 'ArrowRight': move.r = true; break;
    }
  }
  function onKeyUp(e) {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': move.f = false; break;
      case 'KeyS': case 'ArrowDown': move.b = false; break;
      case 'KeyA': case 'ArrowLeft': move.l = false; break;
      case 'KeyD': case 'ArrowRight': move.r = false; break;
    }
  }

  if (els.touch) {
    els.touch.querySelectorAll('button').forEach((btn) => {
      const dir = btn.dataset.dir;
      const set = (v) => {
        if (dir === 'forward') move.f = v;
        if (dir === 'back') move.b = v;
        if (dir === 'left') move.l = v;
        if (dir === 'right') move.r = v;
      };
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); set(true); });
      btn.addEventListener('pointerup', () => set(false));
      btn.addEventListener('pointerleave', () => set(false));
    });
  }

  els.skip?.addEventListener('click', () => {
    if (tunnelDone) return;
    tunnelDone = true;
    tunnelProgress = 1;
    setProgressUI();
    enterRoomPhase();
  });
  els.startBtn?.addEventListener('click', () => roomControls && roomControls.lock());
  els.exitBtn?.addEventListener('click', () => {
    if (roomControls?.isLocked) roomControls.unlock();
    if (document.referrer && document.referrer.includes(location.host) && history.length > 1) {
      history.back();
    } else {
      location.href = '/nexus';
    }
  });

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', () => {
    const w = innerWidth;
    const h = innerHeight;
    tunnelCam.aspect = w / h;
    tunnelCam.updateProjectionMatrix();
    roomCam.aspect = w / h;
    roomCam.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  setProgressUI();

  // ═══════════════════════════════════════
  // Loop
  // ═══════════════════════════════════════
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    const now = performance.now();

    if (phase === 'tunnel' || phase === 'fume') {
      // Particle rush accelerates with progress
      const rush = 1.1 + tunnelProgress * 2.4;
      advanceCylinder(wall, dt, rush);
      advanceCylinder(wall2, dt, rush * 0.85);
      advanceCylinder(wallCore, dt, rush * 1.05);
      advanceCylinder(streaks, dt, rush * 1.4);
      advanceCylinder(dust, dt, rush * 0.7);

      if (phase === 'tunnel' && !tunnelDone) {
        tunnelProgress = Math.min(1, tunnelProgress + dt * 0.014);
        setProgressUI();
        if (tunnelProgress >= 0.985 && !tunnelDone) {
          tunnelDone = true;
          enterRoomPhase();
        }
      }

      const nearest = updateTunnelCamera(tunnelProgress);
      if (typeof nearest === 'number') lastNearestInsight = nearest;

      renderer.render(tunnelScene, tunnelCam);
    } else if (phase === 'room') {
      const delta = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;
      if (roomControls?.isLocked) {
        velocity.x -= velocity.x * 8 * delta;
        velocity.z -= velocity.z * 8 * delta;
        direction.z = Number(move.f) - Number(move.b);
        direction.x = Number(move.r) - Number(move.l);
        direction.normalize();
        const speed = 8.5;
        if (move.f || move.b) velocity.z -= direction.z * speed * delta;
        if (move.l || move.r) velocity.x -= direction.x * speed * delta;
        roomControls.moveRight(-velocity.x * delta);
        roomControls.moveForward(-velocity.z * delta);
        const obj = roomControls.getObject();
        obj.position.y = EYE;
        const r = Math.hypot(obj.position.x, obj.position.z);
        const maxR = roomWalkRadius || 10;
        if (r > maxR) {
          obj.position.x *= maxR / r;
          obj.position.z *= maxR / r;
        }
      }
      renderer.render(roomScene, roomCam);
    }
  }
  animate();
})();
