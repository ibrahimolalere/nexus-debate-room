/* Nexus — Real 3D WebGL Fluid Nebula Sphere Orbit
 * Layout:
 *  - Mobile: 2-col grid, camera/FOV sized so orbs never clip
 *  - Desktop: freer constellation across the full stage + gentle drift
 * Look: fluid smoke + outer aura, per-bubble color
 * Canvas pointerEvents = none → empty space scrolls natively
 */
(function () {
  function loadThree(cb) {
    if (window.THREE) {
      cb();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    script.onload = cb;
    document.head.appendChild(script);
  }

  /** Half-extent of the view frustum at z=0 for a perspective camera looking along -Z. */
  function frustumHalf(camZ, fovDeg, aspect) {
    const halfH = Math.tan((fovDeg * Math.PI) / 360) * camZ;
    return { halfW: halfH * aspect, halfH };
  }

  /** Deterministic pseudo-random in [-1, 1] from integer seed. */
  function seededJitter(seed, salt) {
    const n = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
    return (n - Math.floor(n)) * 2 - 1;
  }

  window.initReal3DSpheresOrbit = function (container, topics, onTopicClick) {
    loadThree(() => {
      const THREE = window.THREE;
      if (!THREE || !container) return;

      container.innerHTML = '';
      container.style.touchAction = 'pan-y';
      container.style.overflow = 'visible';

      const isMobile = typeof window !== 'undefined' && window.innerWidth <= 720;
      const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 400;
      const count = topics.length || 6;

      /* Mobile: 2 columns, N rows. Desktop: open multi-row constellation. */
      const mobileCols = 2;
      const mobileRows = Math.ceil(count / mobileCols);
      /* Sphere radii — mobile large/thumb-friendly; may shrink slightly to fit 2-col FOV */
      const desktopSphereR = 1.58;
      const mobileSphereTarget = isNarrow ? 1.2 : 1.28;
      const hoverScaleMax = isMobile ? 1.1 : 1.16;

      function measureStage() {
        const width = Math.max(
          container.clientWidth || 0,
          isMobile ? Math.min(window.innerWidth - 8, 420) : Math.min(window.innerWidth * 0.98, 1600)
        );
        let height;
        if (isMobile) {
          /* Taller rows for big orbs, but keep aspect ≥ 0.48 so 2-col FOV stays wide enough */
          const rowPx = isNarrow ? 225 : 240;
          const padPx = isNarrow ? 80 : 90;
          height = Math.max(mobileRows * rowPx + padPx, 700);
          const minAspect = 0.48;
          if (width / height < minAspect) {
            height = Math.floor(width / minAspect);
          }
        } else {
          const vh = window.innerHeight || 900;
          height = Math.max(680, Math.min(vh - 150, 920));
        }
        return { width, height };
      }

      let { width, height } = measureStage();
      container.style.width = isMobile ? '100%' : '';
      container.style.height = `${height}px`;

      // ── 3D Scene & Camera ──
      const scene = new THREE.Scene();
      /*
       * Mobile: closer camera + wider FOV so large orbs fill the phone
       * without side clipping (2-col layout still fits).
       */
      const fov = isMobile ? (isNarrow ? 47 : 45) : 38;
      const camZ = isMobile ? (isNarrow ? 15.2 : 14.6) : 15.4;
      const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 100);
      camera.position.set(0, isMobile ? 0.0 : 0.08, camZ);
      camera.lookAt(0, isMobile ? 0.08 : 0.25, 0);

      /**
       * Max mobile radius that still fits two non-overlapping orbs in the frustum:
       *   minSep/2 ≤ limitX  with  limitX = halfW*0.97 − r*1.18 − drift
       */
      function maxMobileRadiusForFrustum() {
        const aspect = width / Math.max(height, 1);
        const { halfW } = frustumHalf(camZ, fov, aspect);
        const hover = hoverScaleMax;
        const auraK = 1.18;
        const drift = 0.08;
        /* r*hover + 0.07 ≤ halfW*0.97 − r*auraK − drift  →  r*(hover+auraK) ≤ halfW*0.97 − drift − 0.07 */
        const budget = halfW * 0.97 - drift - 0.07;
        const denom = hover + auraK;
        return Math.max(0.95, (budget / denom) * 0.96);
      }

      const mobileSphereR = isMobile
        ? Math.min(mobileSphereTarget, maxMobileRadiusForFrustum())
        : mobileSphereTarget;

      /* Visual half-size incl. soft aura — used to keep spheres fully on-screen */
      const visualR = isMobile ? mobileSphereR * 1.18 : desktopSphereR * 1.28;
      /*
       * Hard body separation: centers must stay ≥ 2r * hover + gap.
       * Soft auras may still kiss, but glass orbs never stack.
       */
      const minSep = isMobile
        ? mobileSphereR * 2 * hoverScaleMax + 0.14
        : desktopSphereR * 2 * hoverScaleMax + 0.22;
      /* Reserve room for drift so wander never pushes orbs past the edge */
      const driftBudget = isMobile ? 0.08 : 0.22;

      function stageLimits() {
        const aspect = width / Math.max(height, 1);
        const { halfW, halfH } = frustumHalf(camZ, fov, aspect);
        return {
          halfW,
          halfH,
          limitX: Math.max(0.5, halfW * 0.97 - visualR - driftBudget),
          limitY: Math.max(0.5, halfH * 0.97 - visualR - driftBudget),
        };
      }

      /** Push points apart until every pair is at least minDist apart (XY plane). */
      function separatePoints(points, minDist, limitX, limitY, iterations) {
        const iters = iterations || 28;
        for (let iter = 0; iter < iters; iter++) {
          let moved = false;
          for (let i = 0; i < points.length; i++) {
            for (let j = i + 1; j < points.length; j++) {
              const a = points[i];
              const b = points[j];
              let dx = b.x - a.x;
              let dy = b.y - a.y;
              let dist = Math.hypot(dx, dy);
              if (dist < 1e-5) {
                /* Identical positions — break ties with a tiny seeded nudge */
                dx = seededJitter(i * 7 + j, 31) * 0.01;
                dy = seededJitter(i * 7 + j, 32) * 0.01;
                dist = Math.hypot(dx, dy) || 0.01;
              }
              if (dist < minDist) {
                const push = ((minDist - dist) / dist) * 0.52;
                const ox = dx * push;
                const oy = dy * push;
                a.x -= ox;
                a.y -= oy;
                b.x += ox;
                b.y += oy;
                moved = true;
              }
            }
          }
          for (let i = 0; i < points.length; i++) {
            const p = points[i];
            p.x = Math.max(-limitX, Math.min(limitX, p.x));
            p.y = Math.max(-limitY, Math.min(limitY, p.y));
          }
          if (!moved) break;
        }
        return points;
      }

      /**
       * Mobile — large 2-col orbs, fully in frame, no overlap.
       * Desktop — large staggered cluster with guaranteed no-overlap.
       */
      function layoutAllMobile() {
        const { limitX, limitY } = stageLimits();
        const points = [];
        for (let index = 0; index < count; index++) {
          const row = Math.floor(index / mobileCols);
          const totalRows = mobileRows;
          const isLastRow = row === totalRows - 1;
          const itemsInRow = isLastRow && count % mobileCols === 1 ? 1 : mobileCols;
          const colInRow = itemsInRow === 1 ? 0 : index % mobileCols;

          /* Prefer minSep spacing; only compress if frustum is extremely tight */
          const maxColGap = itemsInRow === 1 ? 0 : (limitX * 2) / Math.max(itemsInRow - 1, 1);
          const colGap = itemsInRow === 1 ? 0 : Math.min(maxColGap, Math.max(minSep, maxColGap * 0.92));
          const maxRowPitch = totalRows <= 1 ? 0 : (limitY * 2) / Math.max(totalRows - 1, 1);
          const rowPitch = totalRows <= 1 ? 0 : Math.min(maxRowPitch, Math.max(minSep, maxRowPitch * 0.92));

          let x = (colInRow - (itemsInRow - 1) / 2) * colGap;
          /* Mild brick offset — still separation-safe */
          if (itemsInRow === 2 && row % 2 === 1) {
            x += colInRow === 0 ? -0.04 : 0.04;
          }
          let y = (totalRows - 1) * rowPitch * 0.5 - row * rowPitch;
          /* Tiny vertical stagger so pairs don't sit on a ruler line */
          y += (colInRow % 2 === 0 ? 0.06 : -0.05);
          const z = row % 2 === 0 ? 0.05 : -0.03;

          points.push({ x, y, z, row, colInRow, colsInRow: itemsInRow });
        }
        separatePoints(points, minSep, limitX, limitY, 30);
        return points;
      }

      function layoutAllDesktop() {
        const { limitX, limitY } = stageLimits();
        /*
         * Uneven rows (5+3 / 4+2) + brick offset + mild scatter,
         * then hard separation so solid orbs never overlap.
         */
        let nTop = Math.ceil(count * 0.6);
        if (nTop >= count) nTop = Math.max(1, count - 1);
        if (nTop < 2 && count >= 3) nTop = 2;
        if (count - nTop === 1 && count >= 5) nTop = count - 2;
        if (nTop === count - nTop && count > 2) nTop += 1;
        const nBottom = count - nTop;

        /* Spacing from sphere size — close but non-overlapping */
        const colGap = minSep * 1.06;
        const rowPitch = minSep * 1.02;
        /* Scatter kept well below half residual gap so separation converges cleanly */
        const jitterAmp = Math.min(0.28, (minSep * 0.12));

        const points = [];
        for (let index = 0; index < count; index++) {
          const inTop = index < nTop;
          const row = inTop ? 0 : 1;
          const itemsInRow = inTop ? nTop : nBottom;
          const colInRow = inTop ? index : index - nTop;

          let x = (colInRow - (itemsInRow - 1) / 2) * colGap;
          let y = row === 0 ? rowPitch * 0.5 : -rowPitch * 0.45;

          /* Asymmetric brick — bottom shifted, top uneven */
          if (row === 1) {
            x += colGap * (itemsInRow <= 2 ? 0.42 : 0.32);
          } else {
            if (colInRow === 0) x -= colGap * 0.08;
            if (colInRow === itemsInRow - 1) x += colGap * 0.12;
            if (colInRow === 1 && itemsInRow >= 4) y += minSep * 0.06;
            if (colInRow === itemsInRow - 2 && itemsInRow >= 5) y -= minSep * 0.05;
          }

          x += seededJitter(index, 1) * jitterAmp;
          y += seededJitter(index, 2) * jitterAmp * 0.9;
          y += (colInRow % 2 === 0 ? 1 : -1) * minSep * 0.05;
          x -= 0.2;
          y += 0.08;

          const z =
            seededJitter(index, 3) * 0.35 +
            (row === 0 ? 0.14 : -0.1) +
            (colInRow % 2 === 0 ? 0.08 : -0.06);

          points.push({ x, y, z, row, colInRow, colsInRow: itemsInRow });
        }

        separatePoints(points, minSep, limitX, limitY, 36);
        return points;
      }

      const mobileSlots = isMobile ? layoutAllMobile() : null;
      const desktopSlots = isMobile ? null : layoutAllDesktop();

      function layoutSlot(index) {
        if (isMobile) return mobileSlots[index];
        return desktopSlots[index];
      }

      // ── WebGL Renderer ──
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.domElement.style.position = 'absolute';
      renderer.domElement.style.inset = '0';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.pointerEvents = 'none'; // Canvas transparent to empty space touches!
      container.appendChild(renderer.domElement);

      // ── 3D Scene Group ──
      const sceneGroup = new THREE.Group();
      scene.add(sceneGroup);

      // ── True 3D Object-Space Shader (Physical Sphere Rotation) ──
      const sphereVertexShader = `
        varying vec3 vObjNormal;
        varying vec3 vObjPosition;
        varying vec3 vViewPosition;

        void main() {
          vObjNormal = normal;
          vObjPosition = position;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPosition = -mvPosition.xyz;
          gl_Position = projectionMatrix * mvPosition;
        }
      `;

      const sphereFragmentShader = `
        uniform float iTime;
        uniform vec3  iBaseColor;
        uniform float iBrightness;
        uniform vec2  iMouse;
        uniform float uHover;
        varying vec3  vObjNormal;
        varying vec3  vObjPosition;
        varying vec3  vViewPosition;

        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453123); }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f *= f * (3. - 2. * f);
          return mix(mix(hash(i + vec2(0.,0.)), hash(i + vec2(1.,0.)), f.x),
                     mix(hash(i + vec2(0.,1.)), hash(i + vec2(1.,1.)), f.x), f.y);
        }
        float fbm(vec2 p){
          float v = 0.0;
          float a = 0.5;
          mat2 m = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
          for(int i=0;i<5;i++){
            v += a * noise(p);
            p = m * p * 2.0;
            a *= 0.5;
          }
          return v;
        }

        /* Nebula tints stay relative to iBaseColor so each sphere keeps its hue */
        vec3 tint1(vec3 base){ return mix(base, vec3(1.0), 0.18); }
        vec3 tint2(vec3 base){
          vec3 lift = mix(base, vec3(1.0), 0.42);
          vec3 cool = mix(base, vec3(0.55, 0.75, 1.0), 0.22);
          return mix(lift, cool, 0.35);
        }

        vec4 blob(vec2 p, vec2 mPos, float timeScale) {
          float scale = 1.6;
          vec2 q = vec2(fbm(p * scale + iTime * 0.12 * timeScale), fbm(p * scale + vec2(5.2,1.3) + iTime * 0.12 * timeScale));
          vec2 r = vec2(fbm(p * scale + q * 1.5 + iTime * 0.18 * timeScale), fbm(p * scale + q * 1.5 + vec2(8.3,2.8) + iTime * 0.18 * timeScale));

          float smoke = fbm(p * scale + r * 0.8);
          float radius = 0.85;
          float distFactor = 1.0 - smoothstep(0.0, radius, length(p - mPos));
          float alpha = pow(smoke, 1.8) * (0.65 + 0.35 * distFactor);

          vec3 c1 = tint1(iBaseColor);
          vec3 c2 = tint2(iBaseColor);
          vec3 color = mix(c1, c2, sin(iTime * 0.6) * 0.5 + 0.5);

          return vec4(color * alpha * iBrightness, alpha);
        }

        void main() {
          vec2 p = vObjNormal.xy * 1.35;
          vec2 m = (iMouse - 0.5) * 2.2;

          vec4 b1 = blob(p, vec2(0.0, 0.0), 1.0);
          vec4 b2 = blob(p, m, 1.4);

          vec3 fluidColor = b1.rgb + b2.rgb * uHover * 1.2;

          // 3D Glass Specular Spot linked to object normal for physical rotation
          vec3 normal = normalize(vObjNormal);
          vec3 viewDir = normalize(vViewPosition);
          vec3 lightDir = normalize(vec3(0.5, 0.85, 1.0));
          float spec = pow(max(dot(reflect(-lightDir, normal), viewDir), 0.0), 32.0);
          vec3 specSpot = vec3(1.0) * spec * 0.85;

          vec3 finalColor = fluidColor + specSpot;
          gl_FragColor = vec4(finalColor, 0.98);
        }
      `;

      // ── Outer Volumetric Billboard Smoke Aura Shader ──
      const auraFragmentShader = `
        uniform float iTime;
        uniform vec3  iBaseColor;
        uniform float iBrightness;
        uniform float uHover;
        varying vec2  vUv;

        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453123); }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f *= f * (3. - 2. * f);
          return mix(mix(hash(i + vec2(0.,0.)), hash(i + vec2(1.,0.)), f.x),
                     mix(hash(i + vec2(0.,1.)), hash(i + vec2(1.,1.)), f.x), f.y);
        }
        float fbm(vec2 p){
          float v = 0.0;
          float a = 0.5;
          mat2 m = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
          for(int i=0;i<5;i++){
            v += a * noise(p);
            p = m * p * 2.0;
            a *= 0.5;
          }
          return v;
        }

        /* Outer nebula keeps the smoke fbm — only the hue follows iBaseColor */
        vec3 tint1(vec3 base){ return mix(base, vec3(1.0), 0.28); }
        vec3 tint2(vec3 base){
          return mix(base, mix(base, vec3(1.0), 0.55), 0.4);
        }

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float dist = length(p);

          float edgeFade = smoothstep(1.0, 0.25, dist);

          float scale = 1.5;
          vec2 q = vec2(fbm(p * scale + iTime * 0.18), fbm(p * scale + vec2(5.2,1.3) + iTime * 0.18));
          vec2 r = vec2(fbm(p * scale + q * 1.5 + iTime * 0.25), fbm(p * scale + q * 1.5 + vec2(8.3,2.8) + iTime * 0.25));

          float smoke = fbm(p * scale + r * 0.9);
          float alpha = pow(smoke, 1.6) * edgeFade * (0.65 + 0.35 * uHover);

          vec3 c1 = tint1(iBaseColor);
          vec3 c2 = tint2(iBaseColor);
          vec3 color = mix(c1, c2, sin(iTime * 0.7) * 0.5 + 0.5);

          gl_FragColor = vec4(color * alpha * iBrightness * 2.0, alpha);
        }
      `;

      // Distinct nebula hues — one unique color per bubble index
      const BUBBLE_PALETTE = [
        [0.13, 0.61, 0.94], // sky blue
        [0.61, 0.54, 0.96], // violet
        [0.96, 0.45, 0.71], // pink
        [0.20, 0.83, 0.60], // emerald
        [1.00, 0.62, 0.26], // amber
        [0.42, 0.78, 0.96], // cyan
        [0.95, 0.40, 0.40], // coral
        [0.77, 0.71, 0.99], // soft lavender
        [0.30, 0.90, 0.75], // mint
        [0.98, 0.79, 0.30], // gold
      ];

      function parseGlowRgb(glow) {
        if (!glow || typeof glow !== 'string') return null;
        const parts = glow.split(',').map((s) => parseFloat(String(s).trim()));
        if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
        return new THREE.Vector3(
          Math.min(1, Math.max(0, parts[0] / 255)),
          Math.min(1, Math.max(0, parts[1] / 255)),
          Math.min(1, Math.max(0, parts[2] / 255))
        );
      }

      function colorForTopic(topic, index) {
        const fromGlow = parseGlowRgb(topic && topic.glow);
        if (fromGlow) return fromGlow;
        const p = BUBBLE_PALETTE[index % BUBBLE_PALETTE.length];
        return new THREE.Vector3(p[0], p[1], p[2]);
      }

      function rgbCss(vec, a) {
        const r = Math.round(vec.x * 255);
        const g = Math.round(vec.y * 255);
        const b = Math.round(vec.z * 255);
        return a == null ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
      }

      // ── Helper: Draw Typography & Topic Image Label Texture ──
      function updateLabelTexture(canvas, topic, imgEl, hoverAlpha, baseColor) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, 512, 512);
        const col = baseColor || colorForTopic(topic, 0);
        const r = Math.round(col.x * 255);
        const g = Math.round(col.y * 255);
        const b = Math.round(col.z * 255);

        // 1. Topic Symbol Image — brighter so photo is clearly visible (not title-only)
        if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(256, 256, 246, 0, Math.PI * 2);
          ctx.clip();

          ctx.globalAlpha = 0.82 + hoverAlpha * 0.15;
          const imgAspect = imgEl.naturalWidth / imgEl.naturalHeight;
          let drawW = 512, drawH = 512;
          if (imgAspect > 1) drawW = 512 * imgAspect;
          else drawH = 512 / imgAspect;
          const drawX = (512 - drawW) / 2;
          const drawY = (512 - drawH) / 2;

          ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);

          // Lighter color wash — keep photo readable, mild nebula tint
          const glassBlend = ctx.createRadialGradient(256, 256, 40, 256, 256, 256);
          glassBlend.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.08)`);
          glassBlend.addColorStop(0.55, `rgba(${Math.round(r * 0.4)}, ${Math.round(g * 0.35)}, ${Math.round(b * 0.7)}, ${0.22 - hoverAlpha * 0.1})`);
          glassBlend.addColorStop(1, 'rgba(8, 10, 32, 0.55)');
          ctx.fillStyle = glassBlend;
          ctx.fillRect(0, 0, 512, 512);

          ctx.restore();
          ctx.globalAlpha = 1.0;
        }

        // 2. Clean Category Title Pill (Centered, Bold White Poppins with Glass Backing)
        const labelText = (topic.label || 'THEMA').toUpperCase();

        let fontSize = 32;
        ctx.font = `700 ${fontSize}px Poppins, Inter, system-ui, sans-serif`;
        while (fontSize > 16 && ctx.measureText(labelText).width > 380) {
          fontSize -= 2;
          ctx.font = `700 ${fontSize}px Poppins, Inter, system-ui, sans-serif`;
        }

        const tw = ctx.measureText(labelText).width;
        const padX = 26, padY = 14;
        const pillW = tw + padX * 2;
        const pillH = fontSize + padY * 2;
        const pillX = 256 - pillW / 2;
        const pillY = 256 - pillH / 2;

        // Frosted Glass Backing Capsule
        ctx.save();
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(pillX, pillY, pillW, pillH, 999);
        } else {
          ctx.rect(pillX, pillY, pillW, pillH);
        }

        const isLight =
          typeof document !== 'undefined' &&
          document.documentElement.getAttribute('data-theme') === 'light';
        const pillGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY + pillH);
        if (isLight) {
          pillGrad.addColorStop(0, `rgba(255, 255, 255, ${0.94 - hoverAlpha * 0.04})`);
          pillGrad.addColorStop(1, `rgba(241, 245, 249, ${0.97 - hoverAlpha * 0.03})`);
        } else {
          pillGrad.addColorStop(0, `rgba(10, 14, 38, ${0.82 - hoverAlpha * 0.15})`);
          pillGrad.addColorStop(1, `rgba(6, 8, 22, ${0.90 - hoverAlpha * 0.15})`);
        }
        ctx.fillStyle = pillGrad;
        ctx.fill();

        ctx.strokeStyle = isLight
          ? `rgba(15, 23, 42, ${0.2 + hoverAlpha * 0.12})`
          : `rgba(255, 255, 255, ${0.60 + hoverAlpha * 0.3})`;
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.restore();

        // Category Title Text — dark on light pills, white on dark
        ctx.fillStyle = isLight ? '#0f172a' : '#FFFFFF';
        ctx.shadowColor = isLight ? 'rgba(255, 255, 255, 0.5)' : 'rgba(0, 0, 0, 0.95)';
        ctx.shadowBlur = isLight ? 3 : 18;
        ctx.shadowOffsetY = isLight ? 0 : 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, 256, 256);
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        // Hover Action Pill ("Entdecken →")
        if (hoverAlpha > 0.12) {
          ctx.globalAlpha = Math.min(1.0, hoverAlpha * 1.2);
          ctx.font = '600 15px Inter, system-ui, sans-serif';
          const btnText = 'Entdecken →';
          const btnW = ctx.measureText(btnText).width;
          const btnPadX = 18, btnPadY = 8;
          const btnX = 256 - btnW / 2 - btnPadX;
          const btnY = 308;

          ctx.fillStyle = rgbCss(col);
          ctx.beginPath();
          if (ctx.roundRect) {
            ctx.roundRect(btnX, btnY, btnW + btnPadX * 2, 30, 999);
          } else {
            ctx.rect(btnX, btnY, btnW + btnPadX * 2, 30);
          }
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(btnText, 256, 323);
          ctx.globalAlpha = 1.0;
        }
      }

      // ── Build 3D Spheres ──
      // Mobile: large thumb-friendly orbs. Desktop: large tight cluster.
      const sphereRadius = isMobile ? mobileSphereR : desktopSphereR;
      const sphereMeshes = [];

      topics.forEach((topic, i) => {
        const sphereColor = colorForTopic(topic, i);
        const slot = layoutSlot(i);
        const { x, y, z } = slot;

        // Outer 3D Glass Sphere Mesh — per-bubble nebula color
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            iTime: { value: 0.0 },
            iBaseColor: { value: sphereColor.clone() },
            iBrightness: { value: 2.0 },
            iMouse: { value: new THREE.Vector2(0.5, 0.5) },
            uHover: { value: 0.0 }
          },
          vertexShader: sphereVertexShader,
          fragmentShader: sphereFragmentShader,
          transparent: true
        });

        const geo = new THREE.SphereGeometry(sphereRadius, 64, 64);
        const sphereMesh = new THREE.Mesh(geo, mat);
        sphereMesh.position.set(x, y, z);

        // Outer Billboard Volumetric Smoke Aura — same hue as glass fluid
        const auraMat = new THREE.ShaderMaterial({
          uniforms: {
            iTime: { value: 0.0 },
            iBaseColor: { value: sphereColor.clone() },
            iBrightness: { value: 2.2 },
            uHover: { value: 0.0 }
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: auraFragmentShader,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false
        });

        // Compact aura so larger mobile orbs can sit close without soft-bleed crop
        const auraGeo = new THREE.PlaneGeometry(
          sphereRadius * (isMobile ? 2.15 : 2.45),
          sphereRadius * (isMobile ? 2.15 : 2.45)
        );
        const auraMesh = new THREE.Mesh(auraGeo, auraMat);
        auraMesh.position.set(0, 0, -0.05);
        sphereMesh.add(auraMesh);

        // Preload preview image (fixed per topic — must show inside the orb)
        const imgEl = new Image();
        const imgUrl = (topic.img || '').trim();
        /* crossOrigin only for remote hosts — required for canvas + WebGL textures */
        if (/^https?:\/\//i.test(imgUrl)) {
          imgEl.crossOrigin = 'anonymous';
        }

        const labelCanvas = document.createElement('canvas');
        labelCanvas.width = 512;
        labelCanvas.height = 512;

        updateLabelTexture(labelCanvas, topic, null, 0.0, sphereColor);

        const labelTexture = new THREE.CanvasTexture(labelCanvas);
        labelTexture.needsUpdate = true;

        const paintLabel = () => {
          updateLabelTexture(labelCanvas, topic, imgEl, 0.0, sphereColor);
          labelTexture.needsUpdate = true;
        };

        imgEl.onload = paintLabel;
        imgEl.onerror = () => {
          console.warn('[orbit] bubble image failed:', imgUrl, '— showing title only until fallback');
          /* Retry once without CORS flag (some CDNs are picky) */
          if (imgEl.crossOrigin && /^https?:\/\//i.test(imgUrl)) {
            const retry = new Image();
            retry.onload = () => {
              updateLabelTexture(labelCanvas, topic, retry, 0.0, sphereColor);
              labelTexture.needsUpdate = true;
              sphereMesh.userData.imgEl = retry;
            };
            retry.src = imgUrl;
          }
        };
        if (imgUrl) imgEl.src = imgUrl;

        // Front-Facing Spatial Billboard Label Mesh
        const labelMat = new THREE.MeshBasicMaterial({
          map: labelTexture,
          transparent: true,
          depthTest: false,
          depthWrite: false
        });
        const labelGeo = new THREE.PlaneGeometry(sphereRadius * 2.05, sphereRadius * 2.05);
        const labelMesh = new THREE.Mesh(labelGeo, labelMat);
        labelMesh.position.set(0, 0, sphereRadius * 0.05);
        sphereMesh.add(labelMesh);

        /*
         * Drift stays well under the separation budget so orbs don't cross.
         * Desktop amp is small; runtime separation is the hard guarantee.
         */
        const driftScale = isMobile ? 0.35 : 0.45;
        sphereMesh.userData = {
          topic,
          index: i,
          baseX: x,
          baseY: y,
          baseZ: z,
          sphereColor,
          labelCanvas,
          labelTexture,
          labelMesh,
          auraMat,
          imgEl,
          hoverProgress: 0.0,
          drift: {
            ampX: (0.12 + Math.abs(seededJitter(i, 11)) * 0.1) * driftScale,
            ampY: (0.1 + Math.abs(seededJitter(i, 12)) * 0.08) * driftScale,
            ampZ: (0.08 + Math.abs(seededJitter(i, 13)) * 0.06) * (isMobile ? 0.5 : 1),
            speedX: 0.22 + Math.abs(seededJitter(i, 14)) * 0.28,
            speedY: 0.18 + Math.abs(seededJitter(i, 15)) * 0.26,
            speedZ: 0.45 + Math.abs(seededJitter(i, 16)) * 0.35,
            phaseX: seededJitter(i, 17) * Math.PI,
            phaseY: seededJitter(i, 18) * Math.PI,
            phaseZ: seededJitter(i, 19) * Math.PI,
          },
        };

        sceneGroup.add(sphereMesh);
        sphereMeshes.push(sphereMesh);
      });

      // ── Container Event Listeners (Transparent Pass-Through for Empty Space) ──
      const raycaster = new THREE.Raycaster();
      const mouse = new THREE.Vector2(0, 0);
      let hoveredMesh = null;
      let activeDragMesh = null;

      let isDragging = false;
      let previousMousePosition = { x: 0, y: 0 };
      let dragDistance = 0;

      function getPointerPos(e) {
        const rect = container.getBoundingClientRect();
        const clientX = e.clientX ?? (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
        const clientY = e.clientY ?? (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
        return {
          x: ((clientX - rect.left) / rect.width) * 2 - 1,
          y: -((clientY - rect.top) / rect.height) * 2 + 1,
          clientX,
          clientY
        };
      }

      function handlePointerMove(e) {
        const p = getPointerPos(e);
        mouse.x = p.x;
        mouse.y = p.y;

        if (isDragging && activeDragMesh) {
          const deltaX = p.clientX - previousMousePosition.x;
          const deltaY = p.clientY - previousMousePosition.y;
          dragDistance += Math.hypot(deltaX, deltaY);

          activeDragMesh.rotation.y += deltaX * 0.018;
          activeDragMesh.rotation.x += deltaY * 0.018;

          previousMousePosition = { x: p.clientX, y: p.clientY };
        }
      }

      function handlePointerDown(e) {
        const p = getPointerPos(e);
        mouse.x = p.x;
        mouse.y = p.y;

        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(sphereMeshes);
        if (intersects.length > 0) {
          isDragging = true;
          dragDistance = 0;
          previousMousePosition = { x: p.clientX, y: p.clientY };
          activeDragMesh = intersects[0].object;
          container.style.cursor = 'grabbing';
        } else {
          isDragging = false;
          activeDragMesh = null;
        }
      }

      function handlePointerUp(e) {
        if (dragDistance < 6 && activeDragMesh && onTopicClick) {
          onTopicClick(activeDragMesh.userData.topic);
        }
        isDragging = false;
        activeDragMesh = null;
        container.style.cursor = hoveredMesh ? 'pointer' : 'default';
      }

      container.addEventListener('mousemove', handlePointerMove);
      container.addEventListener('mousedown', handlePointerDown);
      window.addEventListener('mouseup', handlePointerUp);

      container.addEventListener('touchstart', (e) => {
        const p = getPointerPos(e);
        mouse.x = p.x;
        mouse.y = p.y;

        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(sphereMeshes);
        if (intersects.length > 0) {
          isDragging = true;
          dragDistance = 0;
          previousMousePosition = { x: p.clientX, y: p.clientY };
          activeDragMesh = intersects[0].object;
        } else {
          isDragging = false;
          activeDragMesh = null;
        }
      }, { passive: true });

      container.addEventListener('touchmove', (e) => {
        if (isDragging && activeDragMesh) {
          if (e.cancelable) e.preventDefault();
          handlePointerMove(e);
        }
      }, { passive: false });

      container.addEventListener('touchend', (e) => handlePointerUp(e));

      // ── 3D Render & Animation Loop ──
      const clock = new THREE.Clock();

      function animate() {
        requestAnimationFrame(animate);
        const time = clock.getElapsedTime();

        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(sphereMeshes);

        if (intersects.length > 0) {
          const hit = intersects[0].object;
          if (hoveredMesh !== hit) {
            hoveredMesh = hit;
            container.style.cursor = 'pointer';
          }
        } else {
          if (hoveredMesh) {
            hoveredMesh = null;
            if (!isDragging) container.style.cursor = 'default';
          }
        }

        const { limitX, limitY } = stageLimits();

        sphereMeshes.forEach((mesh, idx) => {
          const isHovered = mesh === hoveredMesh;
          const targetHover = isHovered ? 1.0 : 0.0;
          const u = mesh.userData;

          const diff = targetHover - u.hoverProgress;
          if (Math.abs(diff) > 0.005) {
            u.hoverProgress += diff * 0.14;
            updateLabelTexture(u.labelCanvas, u.topic, u.imgEl, u.hoverProgress, u.sphereColor);
            u.labelTexture.needsUpdate = true;
          }

          if (u.labelMesh) {
            u.labelMesh.quaternion.copy(camera.quaternion);
          }

          const curTime = time + idx * 2.5;
          mesh.material.uniforms.iTime.value = curTime;
          mesh.material.uniforms.uHover.value = u.hoverProgress;

          if (u.auraMat) {
            u.auraMat.uniforms.iTime.value = curTime;
            u.auraMat.uniforms.uHover.value = u.hoverProgress;
          }

          const targetScale = isHovered ? hoverScaleMax : 1.0;
          mesh.scale.setScalar(mesh.scale.x + (targetScale - mesh.scale.x) * 0.12);

          if (!isDragging || activeDragMesh !== mesh) {
            mesh.rotation.y += 0.0035;
          }

          // Gentle free drift — small enough that separation can always resolve
          const d = u.drift;
          const hoverDamp = 1 - u.hoverProgress * 0.55;
          const dx = Math.sin(time * d.speedX + d.phaseX) * d.ampX * hoverDamp;
          const dy = Math.cos(time * d.speedY + d.phaseY) * d.ampY * hoverDamp;
          const dz = Math.sin(time * d.speedZ + d.phaseZ) * d.ampZ;
          const free = isMobile ? 0 : 1;
          const dx2 = Math.sin(time * d.speedX * 0.45 + d.phaseY) * d.ampX * 0.45 * free * hoverDamp;
          const dy2 = Math.sin(time * d.speedY * 0.55 + d.phaseX) * d.ampY * 0.4 * free * hoverDamp;

          let px = u.baseX + dx + dx2;
          let py = u.baseY + dy + dy2;
          px = Math.max(-limitX, Math.min(limitX, px));
          py = Math.max(-limitY, Math.min(limitY, py));
          mesh.position.x = px;
          mesh.position.y = py;
          mesh.position.z = u.baseZ + dz;
        });

        /* Runtime no-overlap: push drifted positions apart every frame */
        for (let iter = 0; iter < 6; iter++) {
          let moved = false;
          for (let i = 0; i < sphereMeshes.length; i++) {
            for (let j = i + 1; j < sphereMeshes.length; j++) {
              const a = sphereMeshes[i];
              const b = sphereMeshes[j];
              /* Scale-aware separation (hovered orb is larger) */
              const sep =
                sphereRadius * (a.scale.x + b.scale.x) + 0.18;
              let dx = b.position.x - a.position.x;
              let dy = b.position.y - a.position.y;
              let dist = Math.hypot(dx, dy);
              if (dist < 1e-5) {
                dx = 0.01;
                dy = 0.01;
                dist = Math.hypot(dx, dy);
              }
              if (dist < sep) {
                const push = ((sep - dist) / dist) * 0.55;
                const ox = dx * push;
                const oy = dy * push;
                a.position.x -= ox;
                a.position.y -= oy;
                b.position.x += ox;
                b.position.y += oy;
                moved = true;
              }
            }
          }
          for (let i = 0; i < sphereMeshes.length; i++) {
            const m = sphereMeshes[i];
            m.position.x = Math.max(-limitX, Math.min(limitX, m.position.x));
            m.position.y = Math.max(-limitY, Math.min(limitY, m.position.y));
          }
          if (!moved) break;
        }

        renderer.render(scene, camera);
      }

      animate();

      // ── Responsive Resize ──
      const onResize = () => {
        const measured = measureStage();
        width = measured.width;
        height = measured.height;
        container.style.height = `${height}px`;
        camera.aspect = width / Math.max(height, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      };
      window.addEventListener('resize', onResize);
    });
  };
})();
