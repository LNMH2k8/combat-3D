/**
 * js/models.js
 * Hệ thống dựng hình 3D sắc nét hoàn toàn bằng code (Procedural 3D Models & Arena):
 * - Đấu trường lôi đài bát giác lơ lửng giữa biển mây, lát đá ngọc khắc pháp trận phát sáng,
 *   8 cột đá cổ chạm phù văn, đèn lồng linh khí và bầu trời đổi màu động + lốc sét + tuyết rơi.
 * - Nhân vật 3D điêu khắc sắc nét (Sculpted Articulated Humanoid Rig) với vân gấm tiên hiệp,
 *   cổ áo giao lĩnh, giáp vai nhiều tầng, tóc đuôi dài chuyển động, áo choàng phân mảnh,
 *   vũ khí điêu khắc tinh xảo và hệ thống hoạt ảnh võ học có giai đoạn lấy đà - ra đòn - thu chiêu.
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  // Bộ đệm texture procedural để tránh vẽ lại nhiều lần và tiết kiệm VRAM
  const _texCache = {};

  function hexToRgbStr(hexInt, alpha) {
    const r = (hexInt >> 16) & 255;
    const g = (hexInt >> 8) & 255;
    const b = hexInt & 255;
    return typeof alpha === 'number'
      ? `rgba(${r},${g},${b},${alpha})`
      : `rgb(${r},${g},${b})`;
  }

  /**
   * Tạo vân gấm lụa tiên hiệp & đường viền giáp kim loại theo từng nguyên tố
   */
  function createRobeFabricTexture(elemCfg) {
    const key = 'robe_' + elemCfg.id;
    if (_texCache[key]) return _texCache[key];

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Gradient nền vải đậm sâu có chiều sâu ánh sáng
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, hexToRgbStr(elemCfg.robePrimary));
    grad.addColorStop(0.55, hexToRgbStr(elemCfg.robePrimary));
    grad.addColorStop(1, hexToRgbStr(elemCfg.robeSecondary));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Hoa văn mây tiên hiệp (cloud scrolls) tinh tế chìm trong vải gấm
    ctx.strokeStyle = hexToRgbStr(elemCfg.trimColor, 0.22);
    ctx.lineWidth = 2;
    for (let y = 24; y < size; y += 48) {
      for (let x = 24; x < size; x += 64) {
        const ox = (Math.floor(y / 48) % 2) * 32;
        ctx.beginPath();
        ctx.arc(x + ox, y, 14, Math.PI * 0.15, Math.PI * 1.15);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + ox + 12, y - 4, 9, Math.PI * 0.9, Math.PI * 1.9);
        ctx.stroke();
      }
    }

    // Dải chỉ vàng thêu dọc và viền gấu áo sắc nét
    ctx.strokeStyle = hexToRgbStr(elemCfg.trimColor, 0.45);
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, size - 12, size - 12);

    ctx.fillStyle = hexToRgbStr(elemCfg.trimColor, 0.72);
    ctx.fillRect(0, size - 16, size, 10);
    ctx.fillStyle = hexToRgbStr(elemCfg.colorInt, 0.55);
    ctx.fillRect(0, size - 22, size, 4);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    _texCache[key] = tex;
    return tex;
  }

  /**
   * Tạo vân đá ngọc bát giác có khắc pháp trận phát sáng ở tâm sân
   */
  function createArenaFloorTexture() {
    if (_texCache.arenaFloor) return _texCache.arenaFloor;

    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    const bgGrad = ctx.createRadialGradient(cx, cy, 30, cx, cy, size * 0.52);
    bgGrad.addColorStop(0, '#183c47');
    bgGrad.addColorStop(0.45, '#112a36');
    bgGrad.addColorStop(0.82, '#0b1c26');
    bgGrad.addColorStop(1, '#07121a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    // Đường vân đá ngọc mảnh (marble veins)
    ctx.save();
    for (let i = 0; i < 48; i++) {
      ctx.beginPath();
      let x = (Math.sin(i * 19.3) * 0.5 + 0.5) * size;
      let y = (Math.cos(i * 7.7) * 0.5 + 0.5) * size;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += Math.sin(i * 3.1 + s * 1.9) * 85;
        y += Math.cos(i * 2.3 + s * 2.4) * 85;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(110, 235, 215, 0.06)' : 'rgba(230, 194, 122, 0.05)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();

    // Lưới gạch bát giác đồng tâm
    ctx.save();
    ctx.translate(cx, cy);
    [130, 225, 330, 430, 485].forEach((r, idx) => {
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + Math.PI / 8;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = idx >= 3 ? 'rgba(230, 194, 122, 0.45)' : 'rgba(90, 232, 216, 0.30)';
      ctx.lineWidth = idx === 4 ? 6 : 2.2;
      ctx.stroke();
    });

    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 115, Math.sin(a) * 115);
      ctx.lineTo(Math.cos(a) * 480, Math.sin(a) * 480);
      ctx.strokeStyle = 'rgba(230, 194, 122, 0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Pháp trận phát sáng rực rỡ tại tâm lôi đài
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 215);
    glow.addColorStop(0, 'rgba(90, 232, 216, 0.38)');
    glow.addColorStop(0.55, 'rgba(230, 194, 122, 0.16)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 215, 0, Math.PI * 2);
    ctx.fill();

    [68, 112, 168, 196].forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = idx % 2 === 0 ? 'rgba(90, 232, 216, 0.85)' : 'rgba(240, 206, 130, 0.80)';
      ctx.lineWidth = idx === 2 ? 3.5 : 2;
      ctx.stroke();
    });

    for (let offset = 0; offset < 2; offset++) {
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + (offset * Math.PI) / 4;
        const px = Math.cos(a) * 166;
        const py = Math.sin(a) * 166;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = offset === 0 ? 'rgba(230, 194, 122, 0.76)' : 'rgba(90, 232, 216, 0.68)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255, 232, 166, 0.88)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI * 2) / 24;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0, -182);
      ctx.beginPath();
      ctx.moveTo(-7, -6);
      ctx.lineTo(7, -6);
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 7);
      if (i % 2 === 0) {
        ctx.moveTo(-5, 1);
        ctx.lineTo(5, 1);
      } else {
        ctx.moveTo(-6, 5);
        ctx.lineTo(6, -1);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(130, 255, 240, 0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    _texCache.arenaFloor = tex;
    return tex;
  }

  /**
   * Tạo texture vòng tròn ma pháp xoay sắc nét (dùng cho tâm sân & Buff ATK Q)
   */
  function createMagicCircleTexture() {
    if (_texCache.magicCircle) return _texCache.magicCircle;

    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.translate(c, c);

    const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, 240);
    grad.addColorStop(0, 'rgba(255,255,255,0.45)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 240, 0, Math.PI * 2);
    ctx.fill();

    [232, 214, 174, 128, 72].forEach((r, i) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = i === 0 || i === 2 ? 'rgba(255,255,255,0.96)' : 'rgba(255,255,255,0.68)';
      ctx.lineWidth = i === 0 ? 5 : 2.5;
      ctx.stroke();
    });

    for (let s = 0; s < 2; s++) {
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3 + (s * Math.PI) / 3;
        const x = Math.cos(a) * 172;
        const y = Math.sin(a) * 172;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.94)';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0, -194);
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.lineTo(8, -7);
      ctx.lineTo(0, 8);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    _texCache.magicCircle = tex;
    return tex;
  }

  /**
   * Tạo texture hạt sáng mềm (radial soft glow) cho particles & biển mây
   */
  function createSoftGlowTexture() {
    if (_texCache.softGlow) return _texCache.softGlow;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    _texCache.softGlow = tex;
    return tex;
  }

  /**
   * Tạo texture cột đá cổ khắc phù văn phát sáng
   */
  function createPillarRuneTexture() {
    if (_texCache.pillarRune) return _texCache.pillarRune;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#1b2733';
    ctx.fillRect(0, 0, 256, 512);

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (let x = 16; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }

    for (let col = 0; col < 4; col++) {
      const cx = col * 64 + 32;
      ctx.strokeStyle = '#6cf7e6';
      ctx.lineWidth = 3;
      for (let row = 0; row < 8; row++) {
        const cy = 54 + row * 56;
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy - 12);
        ctx.lineTo(cx + 10, cy - 12);
        ctx.moveTo(cx, cy - 12);
        ctx.lineTo(cx, cy + 14);
        ctx.moveTo(cx - 8, cy + 2);
        ctx.lineTo(cx + 8, cy + 2);
        if ((row + col) % 2 === 0) {
          ctx.moveTo(cx - 8, cy + 14);
          ctx.lineTo(cx + 8, cy + 14);
        }
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#d4aa57';
    ctx.fillRect(0, 0, 256, 22);
    ctx.fillRect(0, 490, 256, 22);

    const tex = new THREE.CanvasTexture(canvas);
    _texCache.pillarRune = tex;
    return tex;
  }

  /**
   * Xây dựng toàn bộ Đấu Trường Bát Giác Lơ Lửng, Biển Mây, Cột Đá, Đèn Lồng & Bầu Trời Động
   */
  function createArena(scene) {
    const C = Game.Config.CONSTANTS;
    const DEFAULT_SKY = Game.Config.DEFAULT_SKY;
    const arenaGroup = new THREE.Group();
    scene.add(arenaGroup);

    // 1. Hệ thống ánh sáng 3 điểm (Key + Fill + Rim) sắc nét nổi khối nhân vật
    const hemiLight = new THREE.HemisphereLight(DEFAULT_SKY.ambient, 0x1c2b3d, 1.05);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(DEFAULT_SKY.dirLight, 1.55);
    dirLight.position.set(16, 30, 14);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 5;
    dirLight.shadow.camera.far = 90;
    const d = 24;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x6af0e0, 0.78);
    rimLight.position.set(-18, 14, -18);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xffe1b0, 0.35);
    fillLight.position.set(12, 8, -16);
    scene.add(fillLight);

    const centerGlowLight = new THREE.PointLight(0x5ae8d8, 1.4, 26, 1.7);
    centerGlowLight.position.set(0, 2.2, 0);
    arenaGroup.add(centerGlowLight);

    scene.fog = new THREE.FogExp2(DEFAULT_SKY.fog, 0.0082);

    // 2. Bầu trời Gradient Động (Sky Dome Shader)
    const skyUniforms = {
      uTopColor: { value: new THREE.Color(DEFAULT_SKY.top) },
      uHorizonColor: { value: new THREE.Color(DEFAULT_SKY.horizon) },
      uTime: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 0.85 + 0.15, 0.0, 1.0);
          float band = smoothstep(0.0, 0.72, h);
          vec3 col = mix(uHorizonColor, uTopColor, band);
          float wave = sin(dir.x * 6.0 + uTime * 0.25) * cos(dir.z * 5.0 - uTime * 0.2);
          col += uHorizonColor * max(0.0, wave) * 0.09 * (1.0 - band);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), skyMat);
    scene.add(skyDome);

    // Tinh tú trên cao
    const starCount = 340;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.48;
      const rad = 145 + Math.random() * 20;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * rad;
      starPositions[i * 3 + 1] = Math.cos(phi) * rad + 10;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rad;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xfff5d6,
      size: 1.4,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // 3. Lôi đài Bát Giác lát đá ngọc
    const floorTex = createArenaFloorTexture();
    const platformGeo = new THREE.CylinderGeometry(C.ARENA_RADIUS, C.ARENA_RADIUS + 0.8, 1.4, 8);
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x162532,
      roughness: 0.62,
      metalness: 0.32,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.30,
      metalness: 0.22,
      emissive: new THREE.Color(0x16424a),
      emissiveMap: floorTex,
      emissiveIntensity: 0.54,
    });
    const platform = new THREE.Mesh(platformGeo, [sideMat, topMat, sideMat]);
    platform.position.y = -0.7;
    platform.rotation.y = Math.PI / 8;
    platform.receiveShadow = true;
    arenaGroup.add(platform);

    const rimGeo = new THREE.TorusGeometry(C.ARENA_RADIUS + 0.08, 0.24, 8, 8);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xdab464,
      roughness: 0.28,
      metalness: 0.78,
      emissive: 0x5c3e0d,
      emissiveIntensity: 0.45,
    });
    const rimRing = new THREE.Mesh(rimGeo, rimMat);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.rotation.z = Math.PI / 8;
    rimRing.position.y = -0.02;
    arenaGroup.add(rimRing);

    const spireMat = new THREE.MeshStandardMaterial({
      color: 0x13202d,
      roughness: 0.88,
      metalness: 0.1,
      flatShading: true,
    });
    const mainSpire = new THREE.Mesh(new THREE.ConeGeometry(C.ARENA_RADIUS * 0.92, 16, 8), spireMat);
    mainSpire.rotation.x = Math.PI;
    mainSpire.rotation.y = Math.PI / 8;
    mainSpire.position.y = -9.4;
    arenaGroup.add(mainSpire);

    const floatingRocks = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25;
      const dist = C.ARENA_RADIUS + 8 + (i % 3) * 5;
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.4 + (i % 3) * 0.9, 0),
        spireMat
      );
      rock.scale.set(1.2, 1.8, 1.0);
      rock.position.set(Math.cos(a) * dist, -4 - (i % 4) * 2.5, Math.sin(a) * dist);
      arenaGroup.add(rock);
      floatingRocks.push({ mesh: rock, baseY: rock.position.y, phase: i * 0.9 });
    }

    const centerCircleTex = createMagicCircleTexture();
    const centerRuneMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 11.6),
      new THREE.MeshBasicMaterial({
        map: centerCircleTex,
        color: 0x5ae8d8,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    centerRuneMesh.rotation.x = -Math.PI / 2;
    centerRuneMesh.position.y = 0.03;
    arenaGroup.add(centerRuneMesh);

    // 4. 8 Cột đá cổ chạm khắc phù văn & Đèn lồng linh khí
    const pillarTex = createPillarRuneTexture();
    const pillarMat = new THREE.MeshStandardMaterial({
      map: pillarTex,
      roughness: 0.55,
      metalness: 0.25,
      emissive: new THREE.Color(0x289999),
      emissiveMap: pillarTex,
      emissiveIntensity: 0.55,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xc9a050,
      roughness: 0.32,
      metalness: 0.74,
    });
    const lanternCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
    const lanternHaloMat = new THREE.MeshBasicMaterial({
      color: 0x5ae8d8,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const lanterns = [];
    const pillarRadius = C.ARENA_RADIUS + 0.95;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * pillarRadius;
      const pz = Math.sin(a) * pillarRadius;

      const pillarGroup = new THREE.Group();
      pillarGroup.position.set(px, 0, pz);
      pillarGroup.lookAt(0, 0, 0);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.85, 6), sideMat);
      base.position.y = 0.42;
      base.castShadow = true;
      base.receiveShadow = true;
      pillarGroup.add(base);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.86, 6.2, 8), pillarMat);
      shaft.position.y = 3.9;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      pillarGroup.add(shaft);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 0.82, 0.65, 6), capMat);
      cap.position.y = 7.3;
      pillarGroup.add(cap);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({
          color: 0x6df5e6,
          emissive: 0x2ec4b6,
          emissiveIntensity: 0.9,
          roughness: 0.15,
          metalness: 0.2,
        })
      );
      crystal.position.y = 8.45;
      pillarGroup.add(crystal);

      const lanternGroup = new THREE.Group();
      lanternGroup.position.set(0, 5.2, 1.45);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.62, 6), lanternCoreMat);
      const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 6), capMat);
      topRim.position.y = 0.34;
      const botRim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 6), capMat);
      botRim.position.y = -0.34;
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), lanternHaloMat);
      lanternGroup.add(body, topRim, botRim, halo);
      pillarGroup.add(lanternGroup);

      arenaGroup.add(pillarGroup);
      lanterns.push({ lantern: lanternGroup, crystal, phase: i * 0.85 });
    }

    // 5. Biển Mây Bồng Bềnh
    const glowTex = createSoftGlowTexture();
    const cloudMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xbfdcf0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const clouds = [];
    for (let i = 0; i < 68; i++) {
      const sprite = new THREE.Sprite(cloudMat);
      const angle = Math.random() * Math.PI * 2;
      const dist = 20 + Math.random() * 78;
      const y = -16 + Math.random() * 14;
      const scaleX = 18 + Math.random() * 26;
      const scaleY = 7 + Math.random() * 9;
      sprite.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
      sprite.scale.set(scaleX, scaleY, 1);
      arenaGroup.add(sprite);
      clouds.push({ sprite, angle, dist, y, speed: 0.012 + Math.random() * 0.018 });
    }

    // 6. Hạt linh khí bay lơ lửng
    const moteCount = 120;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 4 + Math.random() * 17;
      motePos[i * 3] = Math.cos(a) * r;
      motePos[i * 3 + 1] = Math.random() * 11;
      motePos[i * 3 + 2] = Math.sin(a) * r;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      map: glowTex,
      color: 0x7efce0,
      size: 0.42,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const spiritMotes = new THREE.Points(moteGeo, moteMat);
    arenaGroup.add(spiritMotes);

    // 7. Cơn Lốc Mây Đen Sấm Sét (Lôi Q)
    const stormVortex = new THREE.Group();
    stormVortex.position.set(0, 26, 0);
    stormVortex.visible = false;
    const vortexRings = [];
    for (let i = 0; i < 7; i++) {
      const radius = 4.5 + i * 3.6;
      const ringGeo = new THREE.TorusGeometry(radius, 1.05 + i * 0.25, 10, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x130d24 : 0x5c3de0,
        transparent: true,
        opacity: 0.72 - i * 0.07,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = i * 1.1;
      stormVortex.add(ring);
      vortexRings.push(ring);
    }
    const vortexCore = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 5.4, 9, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x99d6ff,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    vortexCore.position.y = -2.2;
    stormVortex.add(vortexCore);
    scene.add(stormVortex);

    // 8. Hệ thống Tuyết Rơi Trắng Xóa (Băng Q)
    const snowCount = 340;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 48;
      snowPos[i * 3 + 1] = Math.random() * 26;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowSystem = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        map: glowTex,
        color: 0xffffff,
        size: 0.55,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    snowSystem.visible = false;
    scene.add(snowSystem);

    // 9. Biển Nham Thạch Cuồn Cuộn (Lãnh Địa Hỏa Q khi mặt đất sụp đổ)
    const lavaUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };
    const lavaMat = new THREE.ShaderMaterial({
      uniforms: lavaUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(p.x * 0.25 + uTime * 2.2) * cos(p.y * 0.25 - uTime * 1.8) * 0.35;
          p.z += wave;
          vPos = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vec2 p = vPos.xy * 0.16;
          float n1 = sin(p.x * 2.4 + uTime * 1.4) * cos(p.y * 2.1 - uTime * 1.1);
          float n2 = sin((p.x + p.y) * 3.8 - uTime * 2.3) * 0.5;
          float n3 = cos((p.x - p.y) * 5.2 + uTime * 1.8) * 0.25;
          float heat = clamp((n1 + n2 + n3) * 0.5 + 0.52, 0.0, 1.0);
          vec3 crust = vec3(0.18, 0.03, 0.02);
          vec3 magma = vec3(0.95, 0.22, 0.04);
          vec3 goldCore = vec3(1.0, 0.82, 0.22);
          vec3 col = mix(crust, magma, smoothstep(0.22, 0.65, heat));
          col = mix(col, goldCore, smoothstep(0.68, 0.96, heat));
          float distFade = 1.0 - smoothstep(26.0, 58.0, length(vPos.xy));
          gl_FragColor = vec4(col, uOpacity * distFade);
        }
      `,
    });
    const lavaSea = new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 48, 48), lavaMat);
    lavaSea.rotation.x = -Math.PI / 2;
    lavaSea.position.y = -1.25;
    lavaSea.visible = false;
    scene.add(lavaSea);

    const lavaLight = new THREE.PointLight(0xff5514, 0, 55, 1.4);
    lavaLight.position.set(0, 3.5, 0);
    scene.add(lavaLight);

    const domainState = {
      mode: 'normal',
      timer: 0,
      collapseProgress: 0,
      darkProgress: 0,
      woodProgress: 0,
    };

    function setDomainMode(mode, duration) {
      domainState.mode = mode || 'normal';
      domainState.timer = duration || 0;
    }

    const skyState = {
      target: {
        top: new THREE.Color(DEFAULT_SKY.top),
        horizon: new THREE.Color(DEFAULT_SKY.horizon),
        fog: new THREE.Color(DEFAULT_SKY.fog),
        ambient: new THREE.Color(DEFAULT_SKY.ambient),
        dirLight: new THREE.Color(DEFAULT_SKY.dirLight),
      },
      overrideTimer: 0,
      overridePriority: 0,
      stormTimer: 0,
      snowTimer: 0,
    };

    function _applySkyColors(cfg) {
      const c = cfg || DEFAULT_SKY;
      skyState.target.top.setHex(c.top);
      skyState.target.horizon.setHex(c.horizon);
      skyState.target.fog.setHex(c.fog);
      skyState.target.ambient.setHex(c.ambient);
      skyState.target.dirLight.setHex(c.dirLight);
    }

    function setSkyMood(skyCfg, duration, priority) {
      const cfg = skyCfg || DEFAULT_SKY;
      const dur = duration || 0;
      const prio = typeof priority === 'number' ? priority : 1;

      if (cfg && cfg.stormVortex && dur > 0) {
        skyState.stormTimer = Math.max(skyState.stormTimer, dur);
      }
      if (cfg && cfg.snowfall && dur > 0) {
        skyState.snowTimer = Math.max(skyState.snowTimer, dur);
      }

      if (dur <= 0 || skyState.overrideTimer <= 0 || prio >= skyState.overridePriority) {
        _applySkyColors(cfg);
        skyState.overrideTimer = dur;
        skyState.overridePriority = dur > 0 ? prio : 0;
      }
    }

    function resetSky() {
      _applySkyColors(DEFAULT_SKY);
      skyState.overrideTimer = 0;
      skyState.overridePriority = 0;
      skyState.stormTimer = 0;
      skyState.snowTimer = 0;
      domainState.mode = 'normal';
      domainState.timer = 0;
      domainState.collapseProgress = 0;
      domainState.darkProgress = 0;
      domainState.woodProgress = 0;
      platform.position.y = -0.7;
      platform.visible = true;
      rimRing.position.y = -0.02;
      rimRing.visible = true;
      centerRuneMesh.position.y = 0.03;
      centerRuneMesh.visible = true;
      lavaSea.visible = false;
      lavaUniforms.uOpacity.value = 0;
      lavaLight.intensity = 0;
      topMat.color.setHex(0xffffff);
      topMat.emissiveIntensity = 0.54;
    }

    function update(dt, elapsed) {
      skyUniforms.uTime.value = elapsed;

      if (skyState.overrideTimer > 0) {
        skyState.overrideTimer -= dt;
        if (skyState.overrideTimer <= 0) {
          skyState.overrideTimer = 0;
          skyState.overridePriority = 0;
          _applySkyColors(DEFAULT_SKY);
        }
      }
      if (skyState.stormTimer > 0) skyState.stormTimer = Math.max(0, skyState.stormTimer - dt);
      if (skyState.snowTimer > 0) skyState.snowTimer = Math.max(0, skyState.snowTimer - dt);

      const lerpSpeed = Math.min(1, dt * 3.4);
      skyUniforms.uTopColor.value.lerp(skyState.target.top, lerpSpeed);
      skyUniforms.uHorizonColor.value.lerp(skyState.target.horizon, lerpSpeed);
      scene.fog.color.lerp(skyState.target.fog, lerpSpeed);
      hemiLight.color.lerp(skyState.target.ambient, lerpSpeed);
      dirLight.color.lerp(skyState.target.dirLight, lerpSpeed);
      cloudMat.color.lerp(skyState.target.horizon, lerpSpeed * 0.6);

      centerRuneMesh.rotation.z = elapsed * 0.22;
      centerRuneMesh.material.opacity = 0.30 + Math.sin(elapsed * 2.1) * 0.08;
      centerGlowLight.intensity = 1.2 + Math.sin(elapsed * 2.5) * 0.25;

      for (let i = 0; i < lanterns.length; i++) {
        const item = lanterns[i];
        item.lantern.position.y = 5.2 + Math.sin(elapsed * 1.8 + item.phase) * 0.24;
        item.crystal.position.y = 8.45 + Math.sin(elapsed * 2.2 + item.phase) * 0.28;
        item.crystal.rotation.y = elapsed * 1.1 + item.phase;
      }

      for (let i = 0; i < floatingRocks.length; i++) {
        const r = floatingRocks[i];
        r.mesh.position.y = r.baseY + Math.sin(elapsed * 0.7 + r.phase) * 0.65;
        r.mesh.rotation.y += dt * 0.08;
      }

      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.angle += dt * c.speed;
        c.sprite.position.x = Math.cos(c.angle) * c.dist;
        c.sprite.position.z = Math.sin(c.angle) * c.dist;
      }

      const mp = moteGeo.attributes.position.array;
      for (let i = 0; i < moteCount; i++) {
        mp[i * 3 + 1] += dt * (0.55 + (i % 5) * 0.14);
        if (mp[i * 3 + 1] > 12) mp[i * 3 + 1] = 0.2;
      }
      moteGeo.attributes.position.needsUpdate = true;

      stormVortex.visible = skyState.stormTimer > 0;
      if (stormVortex.visible) {
        stormVortex.rotation.y += dt * 4.2;
        for (let i = 0; i < vortexRings.length; i++) {
          vortexRings[i].rotation.z = elapsed * (3.8 - i * 0.35);
        }
        vortexCore.material.opacity = 0.42 + Math.random() * 0.45;
      }

      snowSystem.visible = skyState.snowTimer > 0;
      if (snowSystem.visible) {
        const sp = snowGeo.attributes.position.array;
        for (let i = 0; i < snowCount; i++) {
          sp[i * 3] += Math.sin(elapsed * 2 + i) * dt * 1.6;
          sp[i * 3 + 1] -= dt * (6.2 + (i % 4) * 1.4);
          if (sp[i * 3 + 1] < 0) sp[i * 3 + 1] = 24 + Math.random() * 4;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      // Lãnh địa biến đổi mặt sân (Hỏa Q: sụp đổ thành Biển Nham Thạch | Lôi Q: mặt đất tối sầm)
      if (domainState.timer > 0) {
        domainState.timer -= dt;
        if (domainState.timer <= 0) {
          domainState.timer = 0;
          domainState.mode = 'normal';
        }
      }
      const wantLava = domainState.mode === 'lava' ? 1 : 0;
      const wantDark = domainState.mode === 'dark_thunder' ? 1 : 0;
      const wantWood = domainState.mode === 'wood_green' ? 1 : 0;
      domainState.collapseProgress += (wantLava - domainState.collapseProgress) * Math.min(1, dt * 4.5);
      domainState.darkProgress += (wantDark - domainState.darkProgress) * Math.min(1, dt * 4.5);
      domainState.woodProgress += (wantWood - domainState.woodProgress) * Math.min(1, dt * 4.5);

      const colP = domainState.collapseProgress;
      if (colP > 0.01) {
        lavaSea.visible = true;
        lavaUniforms.uTime.value = elapsed;
        lavaUniforms.uOpacity.value = Math.min(1, colP * 1.25);
        lavaLight.intensity = colP * 3.4;
        const sinkY = -colP * 14.0;
        platform.position.y = -0.7 + sinkY;
        rimRing.position.y = -0.02 + sinkY;
        centerRuneMesh.position.y = 0.03 + sinkY;
        platform.visible = colP < 0.92;
        rimRing.visible = colP < 0.92;
        centerRuneMesh.visible = colP < 0.85;
      } else {
        lavaSea.visible = false;
        lavaLight.intensity = 0;
        platform.position.y = -0.7;
        rimRing.position.y = -0.02;
        centerRuneMesh.position.y = 0.03;
        platform.visible = true;
        rimRing.visible = true;
        centerRuneMesh.visible = true;
      }

      const darkP = domainState.darkProgress;
      const woodP = domainState.woodProgress;
      const floorShade = 1.0 - darkP * 0.84;
      topMat.color.setRGB(
        floorShade * (1 - woodP * 0.55),
        Math.min(1.25, floorShade * (1 - darkP * 0.15) + woodP * 0.35),
        floorShade * (1 - woodP * 0.45) + darkP * 0.08
      );
      topMat.emissiveIntensity = 0.54 * (1 - darkP * 0.86) + woodP * 0.45;
    }

    return {
      group: arenaGroup,
      stormVortex,
      snowSystem,
      setSkyMood,
      setDomainMode,
      resetSky,
      update,
    };
  }

  /**
   * Tạo lưỡi kiếm / đao điêu khắc sắc cạnh bằng ExtrudeGeometry
   */
  function createExtrudedBlade(points, depth, bevel) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      shape.lineTo(points[i][0], points[i][1]);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: depth || 0.022,
      bevelEnabled: true,
      bevelThickness: bevel || 0.012,
      bevelSize: bevel || 0.010,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -(depth || 0.022) * 0.5);
    return geo;
  }

  /**
   * Tạo vũ khí 3D điêu khắc sắc nét theo từng vai trò & nguyên tố
   */
  function buildWeaponMesh(weaponType, elemCfg) {
    const group = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xe6eff6,
      roughness: 0.18,
      metalness: 0.92,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x262e3a,
      roughness: 0.35,
      metalness: 0.8,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: elemCfg.trimColor,
      roughness: 0.24,
      metalness: 0.85,
      emissive: elemCfg.trimColor,
      emissiveIntensity: 0.22,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: elemCfg.colorInt,
      emissive: elemCfg.colorInt,
      emissiveIntensity: 1.35,
      roughness: 0.14,
      metalness: 0.2,
    });

    if (weaponType === 'sword') {
      // Phần Thiên Hỏa Kiếm — chuôi chạm rồng, hộ thủ cánh phượng, lưỡi kiếm vát sắc cạnh có rãnh lửa
      const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.062, 0), trimMat);
      pommel.position.y = -0.14;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.34, 10), darkMetalMat);
      grip.position.y = 0.05;
      const guardCenter = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), glowMat);
      guardCenter.scale.set(1.2, 0.9, 0.7);
      guardCenter.position.y = 0.24;
      const guardWingGeo = createExtrudedBlade([
        [0, 0], [0.26, 0.09], [0.32, 0.16], [0.16, 0.03], [0, -0.04],
        [-0.16, 0.03], [-0.32, 0.16], [-0.26, 0.09],
      ], 0.035, 0.012);
      const guardWings = new THREE.Mesh(guardWingGeo, trimMat);
      guardWings.position.y = 0.23;

      const bladeGeo = createExtrudedBlade([
        [-0.068, 0.24], [0.068, 0.24], [0.052, 1.48], [0, 1.84], [-0.052, 1.48],
      ], 0.018, 0.014);
      const blade = new THREE.Mesh(bladeGeo, metalMat);

      const coreGeo = createExtrudedBlade([
        [-0.022, 0.30], [0.022, 0.30], [0.015, 1.42], [0, 1.66], [-0.015, 1.42],
      ], 0.032, 0.008);
      const core = new THREE.Mesh(coreGeo, glowMat);

      // Hào quang lửa xoáy phủ lưỡi kiếm khi bật Hỏa E
      const flameShell = new THREE.Group();
      const innerFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 1.72, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd24d,
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      innerFlame.position.y = 1.12;
      const outerFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 1.86, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff4514,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      outerFlame.position.y = 1.16;
      flameShell.add(innerFlame, outerFlame);
      flameShell.visible = false;
      group.userData.fireBladeAura = flameShell;

      group.add(pommel, grip, guardCenter, guardWings, blade, core, flameShell);
      group.userData.tipOffset = new THREE.Vector3(0, 1.88, 0);
    } else if (weaponType === 'spear') {
      // Tử Điện Lôi Thương — cán dài bọc khâu vàng, mũi kích 3 nhánh sắc bén tỏa hồ quang
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.034, 2.45, 10), darkMetalMat);
      shaft.position.y = 0.52;
      const butt = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.24, 6), trimMat);
      butt.rotation.x = Math.PI;
      butt.position.y = -0.80;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.052, 0.22, 8), trimMat);
      collar.position.y = 1.78;
      const headGeo = createExtrudedBlade([
        [-0.075, 1.84], [0.075, 1.84], [0.055, 2.26], [0, 2.66], [-0.055, 2.26],
      ], 0.022, 0.014);
      const head = new THREE.Mesh(headGeo, metalMat);
      const coreSpear = new THREE.Mesh(
        createExtrudedBlade([[-0.025, 1.88], [0.025, 1.88], [0, 2.52]], 0.034, 0.008),
        glowMat
      );
      const wingGeo = createExtrudedBlade([
        [0, 1.82], [0.28, 2.02], [0.20, 2.26], [0.08, 1.98],
        [-0.08, 1.98], [-0.20, 2.26], [-0.28, 2.02],
      ], 0.018, 0.009);
      const wings = new THREE.Mesh(wingGeo, glowMat);
      group.add(shaft, butt, collar, head, coreSpear, wings);
      group.userData.tipOffset = new THREE.Vector3(0, 2.68, 0);
    } else if (weaponType === 'dual_blades') {
      // Lưu Thủy Song Đao — đao cong bán nguyệt sắc bén có sống phát quang xanh biếc
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.28, 10), darkMetalMat);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.022, 8, 16), trimMat);
      guard.rotation.x = Math.PI / 2;
      guard.position.y = 0.15;
      const curvedDao = createExtrudedBlade([
        [-0.04, 0.16], [0.05, 0.16], [0.14, 0.64], [0.16, 1.02], [0.02, 1.32], [0.05, 0.96], [0.02, 0.56],
      ], 0.016, 0.010);
      const blade = new THREE.Mesh(curvedDao, metalMat);
      const edgeGlow = new THREE.Mesh(
        createExtrudedBlade([
          [0.035, 0.20], [0.058, 0.20], [0.148, 0.64], [0.168, 1.02], [0.025, 1.33], [0.12, 0.98], [0.10, 0.62],
        ], 0.024, 0.006),
        glowMat
      );
      group.add(grip, guard, blade, edgeGlow);
      group.userData.tipOffset = new THREE.Vector3(0.06, 1.34, 0);
    } else if (weaponType === 'wood_staff') {
      // Trường Cung / Pháp Trượng Linh Mộc — thân gỗ cổ uốn lượn + cánh cung ngọc + bảo châu lơ lửng
      const staff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.040, 2.08, 10),
        new THREE.MeshStandardMaterial({ color: 0x3b2818, roughness: 0.72 })
      );
      staff.position.y = 0.54;
      const upperArc = new THREE.Mesh(
        new THREE.TorusGeometry(0.46, 0.036, 10, 22, Math.PI * 1.25),
        trimMat
      );
      upperArc.position.set(0, 1.66, 0);
      upperArc.rotation.z = -0.68;
      const lotus1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
      lotus1.position.y = 1.72;
      const lotusRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.016, 6, 18),
        new THREE.MeshBasicMaterial({ color: 0x8cffbe, transparent: true, opacity: 0.8 })
      );
      lotusRing.position.y = 1.72;
      group.add(staff, upperArc, lotus1, lotusRing);
      group.userData.tipOffset = new THREE.Vector3(0, 1.88, 0);
    } else if (weaponType === 'greatsword') {
      // Tuyệt Sương Trọng Kiếm — bản rộng kết tinh băng giá góc cạnh
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.042, 0.44, 10), darkMetalMat);
      const guard = new THREE.Mesh(
        createExtrudedBlade([
          [-0.36, 0.20], [-0.14, 0.34], [0, 0.28], [0.14, 0.34], [0.36, 0.20], [0.22, 0.16], [-0.22, 0.16],
        ], 0.055, 0.014),
        trimMat
      );
      const blade = new THREE.Mesh(
        createExtrudedBlade([
          [-0.14, 0.26], [0.14, 0.26], [0.17, 1.05], [0.12, 1.72], [0, 2.16], [-0.12, 1.72], [-0.17, 1.05],
        ], 0.032, 0.018),
        metalMat
      );
      const crystalCore = new THREE.Mesh(
        createExtrudedBlade([
          [-0.055, 0.36], [0.055, 0.36], [0.075, 1.05], [0, 1.92], [-0.075, 1.05],
        ], 0.052, 0.012),
        glowMat
      );
      group.add(grip, guard, blade, crystalCore);
      group.userData.tipOffset = new THREE.Vector3(0, 2.18, 0);
    } else if (weaponType === 'hammer') {
      // Khai Sơn Chiến Chùy — Búa chiến bát giác khổng lồ khắc phù văn Nham vàng rực
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 1.92, 10), darkMetalMat);
      handle.position.y = 0.50;
      const headMat = new THREE.MeshStandardMaterial({
        color: 0x3b2c19,
        roughness: 0.42,
        metalness: 0.65,
      });
      const headCore = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 8), headMat);
      headCore.rotation.z = Math.PI / 2;
      headCore.position.y = 1.54;
      const centerBand = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.34, 8), trimMat);
      centerBand.rotation.z = Math.PI / 2;
      centerBand.position.y = 1.54;
      const faceL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.31, 0.12, 8), glowMat);
      faceL.rotation.z = Math.PI / 2;
      faceL.position.set(-0.50, 1.54, 0);
      const faceR = faceL.clone();
      faceR.position.x = 0.50;
      const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 6), trimMat);
      topSpike.position.y = 2.02;
      group.add(handle, headCore, centerBand, faceL, faceR, topSpike);
      group.userData.tipOffset = new THREE.Vector3(0, 1.72, 0);
    }

    return group;
  }

  /**
   * Tạo Sách Ma Pháp bay lơ lửng tinh xảo (cho Buff & Heal)
   */
  function buildFloatingTome(elemCfg) {
    const tome = new THREE.Group();
    const coverMat = new THREE.MeshStandardMaterial({
      color: elemCfg.robePrimary,
      roughness: 0.32,
      metalness: 0.62,
      emissive: elemCfg.colorInt,
      emissiveIntensity: 0.25,
    });
    const pageMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: elemCfg.colorInt,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });
    const spineMat = new THREE.MeshStandardMaterial({
      color: elemCfg.trimColor,
      metalness: 0.85,
      roughness: 0.22,
    });

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.46, 0.085), spineMat);
    tome.add(spine);

    const leftWing = new THREE.Group();
    const leftCover = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.032), coverMat);
    leftCover.position.x = -0.16;
    const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.48, 0.015), spineMat);
    leftTrim.position.set(-0.16, 0, -0.014);
    const leftPage = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.026), pageMat);
    leftPage.position.set(-0.15, 0, 0.025);
    leftWing.add(leftCover, leftTrim, leftPage);
    leftWing.rotation.y = 0.45;

    const rightWing = new THREE.Group();
    const rightCover = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.032), coverMat);
    rightCover.position.x = 0.16;
    const rightTrim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.48, 0.015), spineMat);
    rightTrim.position.set(0.16, 0, -0.014);
    const rightPage = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.026), pageMat);
    rightPage.position.set(0.15, 0, 0.025);
    rightWing.add(rightCover, rightTrim, rightPage);
    rightWing.rotation.y = -0.45;

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.40, 0.018, 8, 24),
      new THREE.MeshBasicMaterial({
        color: elemCfg.colorInt,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
      })
    );
    halo.position.z = -0.06;

    tome.add(leftWing, rightWing, halo);
    return { group: tome, leftWing, rightWing, halo };
  }

  /**
   * Mô hình Nhân Vật 3D điêu khắc chuẩn tỉ lệ người (Sculpted Articulated Humanoid Rig)
   */
  class CharacterRig {
    constructor(charConfig, isBot) {
      this.config = charConfig;
      this.isBot = !!isBot;
      this.elemCfg = Game.Config.ELEMENTS[charConfig.element] || Game.Config.ELEMENTS.fire;
      this.role = charConfig.role;

      this.root = new THREE.Group();
      this.parts = {};
      this.attachments = {};

      this.animState = 'idle';
      this.animTimer = 0;
      this.animDuration = 0.45;
      this.comboIndex = 0;

      this._buildHumanoid();
      this._buildPersistentAuras();
    }

    _buildHumanoid() {
      const e = this.elemCfg;
      const isTank = this.role === 'tank';
      const isCaster = this.role === 'buff' || this.role === 'heal';
      const bulk = isTank ? 1.24 : isCaster ? 0.94 : 1.04;
      const heightScale = isTank ? 1.09 : 1.0;

      const fabricTex = createRobeFabricTexture(e);

      const primaryMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: fabricTex,
        roughness: 0.44,
        metalness: isTank ? 0.42 : 0.16,
      });
      const secondaryMat = new THREE.MeshStandardMaterial({
        color: e.robeSecondary,
        roughness: 0.48,
        metalness: 0.24,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: e.trimColor,
        roughness: 0.24,
        metalness: 0.84,
        emissive: e.trimColor,
        emissiveIntensity: 0.20,
      });
      const accentGlowMat = new THREE.MeshStandardMaterial({
        color: e.colorInt,
        emissive: e.colorInt,
        emissiveIntensity: 1.15,
        roughness: 0.16,
      });
      const skinMat = new THREE.MeshStandardMaterial({
        color: 0xf4d7be,
        roughness: 0.58,
        metalness: 0.04,
      });
      const hairMat = new THREE.MeshStandardMaterial({
        color: this.role === 'heal' || this.config.element === 'ice' ? 0xe4f1f8 : 0x141824,
        roughness: 0.46,
        metalness: 0.12,
      });
      const bootMat = new THREE.MeshStandardMaterial({
        color: 0x151a24,
        roughness: 0.48,
        metalness: 0.45,
      });

      this.primaryMat = primaryMat;
      this.secondaryMat = secondaryMat;
      this._basePrimaryEmissive = primaryMat.emissive.clone();
      this._basePrimaryEmissiveIntensity = primaryMat.emissiveIntensity;
      this._baseSecondaryEmissive = secondaryMat.emissive.clone();
      this._baseSecondaryEmissiveIntensity = secondaryMat.emissiveIntensity;
      this._atkBuffEmissiveActive = false;

      // Vòng định vị dưới chân sắc nét (Xanh ngọc cho Người chơi, Đỏ chu sa cho Bot)
      const ringColor = this.isBot ? 0xff4942 : 0x5ae8d8;
      const groundRing = new THREE.Mesh(
        new THREE.RingGeometry(0.68, 0.84, 32),
        new THREE.MeshBasicMaterial({
          color: ringColor,
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      groundRing.rotation.x = -Math.PI / 2;
      groundRing.position.y = 0.04;
      this.root.add(groundRing);
      this.parts.groundRing = groundRing;

      // Body root
      const body = new THREE.Group();
      body.scale.set(1, heightScale, 1);
      this.root.add(body);
      this.parts.body = body;

      // === PELVIS & VẠT PHÁP BÀO NHIỀU LỚP ===
      const pelvis = new THREE.Group();
      pelvis.position.y = 0.96;
      body.add(pelvis);
      this.parts.pelvis = pelvis;

      const hipMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.20 * bulk, 0.24 * bulk, 0.22, 14),
        secondaryMat
      );
      hipMesh.scale.set(1.06, 1, 0.84);
      hipMesh.castShadow = true;
      pelvis.add(hipMesh);

      // Đai lưng ngọc bội nhiều lớp
      const belt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.23 * bulk, 0.235 * bulk, 0.12, 14),
        trimMat
      );
      belt.scale.set(1.06, 1, 0.86);
      belt.position.y = 0.06;
      pelvis.add(belt);

      const beltBuckle = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), accentGlowMat);
      beltBuckle.position.set(0, 0.06, 0.21 * bulk);
      pelvis.add(beltBuckle);

      // Vạt trước xẻ tà uốn cong có viền vàng
      const frontTabardPivot = new THREE.Group();
      frontTabardPivot.position.set(0, 0.02, 0.18 * bulk);
      const tabardShape = createExtrudedBlade([
        [-0.14 * bulk, 0], [0.14 * bulk, 0], [0.19 * bulk, -0.68], [0, -0.78], [-0.19 * bulk, -0.68],
      ], 0.022, 0.008);
      const frontTabard = new THREE.Mesh(tabardShape, primaryMat);
      frontTabard.castShadow = true;
      frontTabardPivot.add(frontTabard);
      frontTabardPivot.rotation.x = -0.09;
      pelvis.add(frontTabardPivot);
      this.parts.frontTabard = frontTabardPivot;

      // Vạt sau xẻ đôi tạo dáng bay mượt mà
      const backRobePivot = new THREE.Group();
      backRobePivot.position.set(0, 0.02, -0.18 * bulk);
      [-1, 1].forEach((side) => {
        const tail = new THREE.Mesh(
          createExtrudedBlade([
            [0.02 * side, 0], [0.24 * side * bulk, 0], [0.32 * side * bulk, -0.82], [0.06 * side, -0.90],
          ], 0.024, 0.008),
          primaryMat
        );
        tail.castShadow = true;
        backRobePivot.add(tail);
      });
      backRobePivot.rotation.x = 0.15;
      pelvis.add(backRobePivot);
      this.parts.backRobe = backRobePivot;

      // Giáp hông / Tà áo 2 bên
      [-1, 1].forEach((side) => {
        const tasset = new THREE.Mesh(
          createExtrudedBlade([
            [0, 0], [0.16, -0.08], [0.22, -0.66], [0.04, -0.74], [-0.14, -0.62], [-0.14, -0.06],
          ], 0.028, 0.008),
          isTank ? trimMat : secondaryMat
        );
        tasset.position.set(side * 0.24 * bulk, 0.0, 0);
        tasset.rotation.y = Math.PI / 2;
        tasset.rotation.z = side * 0.16;
        pelvis.add(tasset);
      });

      // === TORSO (THÂN TRÊN DÁNG V-TAPER ANH HÙNG) ===
      const torso = new THREE.Group();
      torso.position.y = 0.12;
      pelvis.add(torso);
      this.parts.torso = torso;

      // Ngực & Eo điêu khắc thuôn gọn
      const chest = new THREE.Mesh(
        new THREE.CylinderGeometry(0.29 * bulk, 0.19 * bulk, 0.58, 16),
        primaryMat
      );
      chest.scale.set(1.08, 1, 0.78);
      chest.position.y = 0.29;
      chest.castShadow = true;
      torso.add(chest);

      // Cổ áo giao lĩnh (vạt chéo chữ Y phong cách Tiên Hiệp) + Giáp ngực
      const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.085 * bulk, 0.42, 0.06), trimMat);
      lapelL.position.set(-0.06 * bulk, 0.36, 0.19 * bulk);
      lapelL.rotation.z = -0.36;
      const lapelR = new THREE.Mesh(new THREE.BoxGeometry(0.085 * bulk, 0.42, 0.06), trimMat);
      lapelR.position.set(0.06 * bulk, 0.36, 0.195 * bulk);
      lapelR.rotation.z = 0.36;
      torso.add(lapelL, lapelR);

      if (isTank) {
        const breastPlate = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32 * bulk, 0.24 * bulk, 0.40, 8),
          trimMat
        );
        breastPlate.scale.set(1.06, 1, 0.84);
        breastPlate.position.y = 0.34;
        torso.add(breastPlate);
      }

      const coreEmblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), accentGlowMat);
      coreEmblem.position.set(0, 0.38, 0.23 * bulk);
      torso.add(coreEmblem);

      // Cổ áo cao mở phía trước (+Z) ôm cao hai bên & sau gáy
      const collarMat = trimMat.clone();
      collarMat.side = THREE.DoubleSide;
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.22, 0.18, 14, 1, true, Math.PI * 0.3, Math.PI * 1.4),
        collarMat
      );
      collar.position.y = 0.59;
      torso.add(collar);

      // Áo choàng dài phân 2 đốt chuyển động uyển chuyển (Upper + Lower Cloak)
      const cloakPivot = new THREE.Group();
      cloakPivot.position.set(0, 0.55, -0.18 * bulk);
      const cloakUpper = new THREE.Mesh(
        createExtrudedBlade([
          [-0.28 * bulk, 0], [0.28 * bulk, 0], [0.36 * bulk, -0.62], [-0.36 * bulk, -0.62],
        ], 0.022, 0.008),
        isCaster ? primaryMat : secondaryMat
      );
      cloakUpper.castShadow = true;
      cloakPivot.add(cloakUpper);

      const cloakLowerPivot = new THREE.Group();
      cloakLowerPivot.position.set(0, -0.60, 0);
      const cloakLower = new THREE.Mesh(
        createExtrudedBlade([
          [-0.36 * bulk, 0], [0.36 * bulk, 0], [0.44 * bulk, -0.58], [0, -0.68], [-0.44 * bulk, -0.58],
        ], 0.022, 0.008),
        isCaster ? primaryMat : secondaryMat
      );
      cloakLower.castShadow = true;
      const cloakHem = new THREE.Mesh(
        new THREE.BoxGeometry(0.84 * bulk, 0.055, 0.036),
        trimMat
      );
      cloakHem.position.set(0, -0.56, 0);
      cloakLowerPivot.add(cloakLower, cloakHem);
      cloakPivot.add(cloakLowerPivot);
      torso.add(cloakPivot);
      this.parts.cloak = cloakPivot;
      this.parts.cloakLower = cloakLowerPivot;

      // Dải lụa tiên hiệp (Hỗn Thiên Lăng) uốn cong sau vai hoặc Vòng phù văn sau lưng
      this.parts.ribbons = [];
      if (this.role === 'dps' || this.role === 'heal') {
        const ribbonMat = new THREE.MeshStandardMaterial({
          color: e.trimColor,
          emissive: e.colorInt,
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0.88,
          roughness: 0.25,
          side: THREE.DoubleSide,
        });
        const arcCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.76, -0.62, 0.16),
          new THREE.Vector3(-0.62, 0.22, -0.18),
          new THREE.Vector3(-0.32, 0.62, -0.32),
          new THREE.Vector3(0.32, 0.62, -0.32),
          new THREE.Vector3(0.62, 0.22, -0.18),
          new THREE.Vector3(0.76, -0.62, 0.16),
        ]);
        const ribbonMesh = new THREE.Mesh(
          new THREE.TubeGeometry(arcCurve, 32, 0.040, 8, false),
          ribbonMat
        );
        ribbonMesh.position.y = 0.22;
        torso.add(ribbonMesh);
        this.parts.ribbons.push(ribbonMesh);
      } else if (this.role === 'buff') {
        const backHalo = new THREE.Group();
        backHalo.position.set(0, 0.56, -0.30);
        const outerH = new THREE.Mesh(
          new THREE.TorusGeometry(0.52, 0.022, 8, 28),
          new THREE.MeshBasicMaterial({
            color: e.colorInt,
            transparent: true,
            opacity: 0.82,
            blending: THREE.AdditiveBlending,
          })
        );
        const innerH = new THREE.Mesh(
          new THREE.TorusGeometry(0.36, 0.014, 6, 6),
          new THREE.MeshBasicMaterial({
            color: e.trimColor,
            transparent: true,
            opacity: 0.85,
          })
        );
        backHalo.add(outerH, innerH);
        torso.add(backHalo);
        this.parts.backHalo = backHalo;
      }

      // === ĐẦU, TÓC ĐUÔI DÀI & VƯƠNG MIỆN / MŨ GIÁP ===
      const headGroup = new THREE.Group();
      headGroup.position.y = 0.66;
      torso.add(headGroup);
      this.parts.head = headGroup;

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.084, 0.15, 12), skinMat);
      neck.position.y = -0.02;
      headGroup.add(neck);

      // Khuôn mặt oval cân đối (hơi thon cằm)
      const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.162, 18, 16), skinMat);
      headMesh.scale.set(0.92, 1.06, 0.96);
      headMesh.position.y = 0.15;
      headMesh.castShadow = true;
      headGroup.add(headMesh);

      // Mái tóc ôm trán + búi tóc cao + đuôi tóc dài bay sau gáy
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.172, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.64),
        hairMat
      );
      hairCap.scale.set(0.96, 1.06, 1.0);
      hairCap.position.set(0, 0.17, -0.015);
      headGroup.add(hairCap);

      // Hai lọn tóc mai rủ hai bên mặt
      [-1, 1].forEach((side) => {
        const lock = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.24, 6), hairMat);
        lock.rotation.x = Math.PI;
        lock.rotation.z = side * 0.14;
        lock.position.set(side * 0.135, 0.08, 0.075);
        headGroup.add(lock);
      });

      const topknot = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), hairMat);
      topknot.position.set(0, 0.35, -0.03);
      headGroup.add(topknot);

      // Đuôi tóc dài chuyển động mượt sau lưng
      const hairTailPivot = new THREE.Group();
      hairTailPivot.position.set(0, 0.28, -0.15);
      const hairTail = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.68, 8), hairMat);
      hairTail.rotation.x = Math.PI + 0.22;
      hairTail.position.set(0, -0.32, -0.08);
      hairTailPivot.add(hairTail);
      headGroup.add(hairTailPivot);
      this.parts.hairTail = hairTailPivot;

      if (isTank) {
        const helmBand = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.032, 8, 16), trimMat);
        helmBand.rotation.x = Math.PI / 2;
        helmBand.position.y = 0.23;
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 4), accentGlowMat);
        crest.position.set(0, 0.36, 0.10);
        const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.28, 6), trimMat);
        hornL.position.set(-0.17, 0.33, 0.02);
        hornL.rotation.z = 0.48;
        const hornR = hornL.clone();
        hornR.position.x = 0.17;
        hornR.rotation.z = -0.48;
        headGroup.add(helmBand, crest, hornL, hornR);
      } else {
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.072, 0.10, 8), trimMat);
        crown.position.set(0, 0.35, -0.03);
        const crownGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), accentGlowMat);
        crownGem.position.set(0, 0.36, 0.055);
        const hairpin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), accentGlowMat);
        hairpin.rotation.z = Math.PI / 2;
        hairpin.position.set(0, 0.35, -0.03);
        headGroup.add(crown, crownGem, hairpin);
      }

      // Đôi mắt linh khí sắc bén có viền mi trên
      [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.016, 0.02), accentGlowMat);
        eye.position.set(side * 0.054, 0.155, 0.148);
        eye.rotation.z = side * 0.09;
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.012, 0.022), hairMat);
        brow.position.set(side * 0.056, 0.184, 0.150);
        brow.rotation.z = -side * 0.14;
        headGroup.add(eye, brow);
      });

      // === TAY TRÁI & TAY PHẢI (Giáp vai cánh nhiều tầng -> Cánh tay -> Khuỷu -> Cẳng tay) ===
      const armOffset = 0.34 * bulk;
      ['L', 'R'].forEach((sideKey) => {
        const sign = sideKey === 'L' ? -1 : 1;
        const shoulder = new THREE.Group();
        shoulder.position.set(sign * armOffset, 0.51, 0);
        torso.add(shoulder);
        this.parts['shoulder' + sideKey] = shoulder;

        // Giáp vai nhiều tầng có cánh vểnh uy phong
        const pauldronSize = isTank ? 0.22 : isCaster ? 0.13 : 0.165;
        const pauldron = new THREE.Mesh(
          new THREE.SphereGeometry(pauldronSize, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
          isTank ? trimMat : primaryMat
        );
        pauldron.position.set(sign * 0.04, 0.05, 0);
        pauldron.rotation.z = -sign * 0.30;
        shoulder.add(pauldron);

        const pauldronFin = new THREE.Mesh(
          createExtrudedBlade([
            [0, 0], [sign * 0.22, 0.09], [sign * 0.28, 0.18], [sign * 0.06, 0.12],
          ], 0.024, 0.008),
          trimMat
        );
        pauldronFin.position.set(sign * 0.02, 0.06, 0);
        shoulder.add(pauldronFin);

        const upperArm = new THREE.Mesh(
          new THREE.CylinderGeometry(0.072 * bulk, 0.062 * bulk, 0.33, 12),
          primaryMat
        );
        upperArm.position.y = -0.16;
        upperArm.castShadow = true;
        shoulder.add(upperArm);

        const elbow = new THREE.Group();
        elbow.position.y = -0.32;
        shoulder.add(elbow);
        this.parts['elbow' + sideKey] = elbow;

        const forearm = new THREE.Mesh(
          new THREE.CylinderGeometry(
            isCaster ? 0.062 : 0.062 * bulk,
            isCaster ? 0.125 : 0.050 * bulk,
            0.30,
            12
          ),
          isCaster ? primaryMat : trimMat
        );
        forearm.position.y = -0.14;
        forearm.castShadow = true;
        elbow.add(forearm);

        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 10), skinMat);
        hand.position.y = -0.30;
        elbow.add(hand);

        const weaponMount = new THREE.Group();
        weaponMount.position.set(0, -0.31, 0.04);
        weaponMount.rotation.x = Math.PI * 0.42;
        elbow.add(weaponMount);
        this.parts['weaponMount' + sideKey] = weaponMount;
      });

      // === CHÂN TRÁI & CHÂN PHẢI (Đùi -> Giáp gối -> Cẳng chân -> Ủng chiến) ===
      ['L', 'R'].forEach((sideKey) => {
        const sign = sideKey === 'L' ? -1 : 1;
        const hip = new THREE.Group();
        hip.position.set(sign * 0.135 * bulk, -0.06, 0);
        pelvis.add(hip);
        this.parts['hip' + sideKey] = hip;

        const thigh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.095 * bulk, 0.076 * bulk, 0.44, 12),
          secondaryMat
        );
        thigh.position.y = -0.22;
        thigh.castShadow = true;
        hip.add(thigh);

        const knee = new THREE.Group();
        knee.position.y = -0.44;
        hip.add(knee);
        this.parts['knee' + sideKey] = knee;

        const kneeGuard = new THREE.Mesh(new THREE.OctahedronGeometry(0.068 * bulk, 0), trimMat);
        kneeGuard.position.set(0, 0.01, 0.065 * bulk);
        knee.add(kneeGuard);

        const shin = new THREE.Mesh(
          new THREE.CylinderGeometry(0.074 * bulk, 0.058 * bulk, 0.44, 12),
          bootMat
        );
        shin.position.y = -0.22;
        shin.castShadow = true;
        knee.add(shin);

        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12 * bulk, 0.085, 0.24), bootMat);
        foot.position.set(0, -0.42, 0.055);
        knee.add(foot);
      });

      // === GẮN VŨ KHÍ ĐẶC TRƯNG ===
      if (this.config.weaponType === 'tome') {
        const tomeObj = buildFloatingTome(e);
        tomeObj.group.position.set(0.68, 1.55, 0.28);
        this.root.add(tomeObj.group);
        this.parts.floatingTome = tomeObj;
      } else {
        const mainWep = buildWeaponMesh(this.config.weaponType, e);
        this.parts.weaponMountR.add(mainWep);
        this.parts.weaponR = mainWep;
        if (mainWep.userData.fireBladeAura) {
          this.attachments.fireBladeAura = mainWep.userData.fireBladeAura;
        }
        if (this.config.weaponType === 'dual_blades') {
          const offWep = buildWeaponMesh('dual_blades', e);
          this.parts.weaponMountL.add(offWep);
          this.parts.weaponL = offWep;
        }
      }
    }

    /**
     * Dựng sẵn các hào quang & trạng thái gắn trực tiếp lên nhân vật
     */
    _buildPersistentAuras() {
      const glowTex = createSoftGlowTexture();

      // 1. Khiên Nham (khối đa giác vàng đá phát sáng)
      const geoShieldGroup = new THREE.Group();
      geoShieldGroup.position.y = 1.08;
      const shieldShell = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.22, 0),
        new THREE.MeshStandardMaterial({
          color: 0xf5c851,
          emissive: 0xd99b26,
          emissiveIntensity: 0.65,
          transparent: true,
          opacity: 0.28,
          roughness: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const shieldWire = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.25, 0),
        new THREE.MeshBasicMaterial({
          color: 0xffe694,
          wireframe: true,
          transparent: true,
          opacity: 0.85,
        })
      );
      geoShieldGroup.add(shieldShell, shieldWire);
      geoShieldGroup.visible = false;
      this.root.add(geoShieldGroup);
      this.attachments.geoShield = geoShieldGroup;

      // 2. 4 Quả Cầu Nước xoay đều sau lưng (Buff HP Q)
      const waterOrbsGroup = new THREE.Group();
      waterOrbsGroup.position.set(0, 1.32, -0.45);
      const orbMat = new THREE.MeshStandardMaterial({
        color: 0x38d9ff,
        emissive: 0x1ea8ff,
        emissiveIntensity: 1.25,
        roughness: 0.1,
        metalness: 0.1,
        transparent: true,
        opacity: 0.92,
      });
      const orbGlowMat = new THREE.MeshBasicMaterial({
        color: 0x9cf7ff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const waterOrbs = [];
      for (let i = 0; i < 4; i++) {
        const orbHolder = new THREE.Group();
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), orbMat);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), orbGlowMat);
        orbHolder.add(sphere, halo);
        waterOrbsGroup.add(orbHolder);
        waterOrbs.push(orbHolder);
      }
      waterOrbsGroup.visible = false;
      this.root.add(waterOrbsGroup);
      this.attachments.waterOrbs = { group: waterOrbsGroup, orbs: waterOrbs };

      // 3. Buff ATK E: ánh sáng đỏ rực & đốm lửa lập lòe bay quanh người DPS
      const atkBuffGroup = new THREE.Group();
      const redShell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.82, 1.9, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff3219,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      redShell.position.y = 1.0;
      atkBuffGroup.add(redShell);

      const emberCount = 28;
      const emberPositions = new Float32Array(emberCount * 3);
      for (let i = 0; i < emberCount; i++) {
        const a = (i / emberCount) * Math.PI * 2;
        const r = 0.55 + Math.random() * 0.48;
        emberPositions[i * 3] = Math.cos(a) * r;
        emberPositions[i * 3 + 1] = Math.random() * 2.0;
        emberPositions[i * 3 + 2] = Math.sin(a) * r;
      }
      const emberGeo = new THREE.BufferGeometry();
      emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
      const emberPoints = new THREE.Points(
        emberGeo,
        new THREE.PointsMaterial({
          map: glowTex,
          color: 0xff6229,
          size: 0.34,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      atkBuffGroup.add(emberPoints);
      atkBuffGroup.visible = false;
      this.root.add(atkBuffGroup);
      this.attachments.atkBuffAura = { group: atkBuffGroup, emberGeo, emberCount };

      // 4. Hồ quang điện xanh tím quanh người (Lôi DPS E — kích thước lớn gấp 2.5x sắc nét)
      const lightningGroup = new THREE.Group();
      const arcMat = new THREE.MeshBasicMaterial({
        color: 0x9b7cff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      });
      const arcs = [];
      for (let i = 0; i < 4; i++) {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.95 + i * 0.28, 0.042, 6, 20), arcMat);
        arc.position.y = 0.55 + i * 0.48;
        arc.rotation.x = Math.PI / 2 + (i - 1.5) * 0.45;
        lightningGroup.add(arc);
        arcs.push(arc);
      }
      lightningGroup.visible = false;
      this.root.add(lightningGroup);
      this.attachments.lightningAura = { group: lightningGroup, arcs };

      // 4b. Hào quang Lửa Vàng (Hỏa Q bay trên không) & Ánh Sáng Trắng Tinh Khiết (Băng Q)
      const goldenAura = new THREE.Mesh(
        new THREE.SphereGeometry(1.45, 16, 14),
        new THREE.MeshBasicMaterial({
          color: 0xffd24d,
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      goldenAura.scale.set(0.95, 1.45, 0.95);
      goldenAura.position.y = 1.15;
      goldenAura.visible = false;
      this.root.add(goldenAura);
      this.attachments.goldenFireAura = goldenAura;

      const whiteAura = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 16, 14),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      whiteAura.scale.set(0.95, 1.45, 0.95);
      whiteAura.position.y = 1.15;
      whiteAura.visible = false;
      this.root.add(whiteAura);
      this.attachments.whiteIceAura = whiteAura;

      // 5. Hóa đá (Tank Q)
      const stoneMesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.04, 0),
        new THREE.MeshStandardMaterial({
          color: 0xc99c47,
          roughness: 0.85,
          metalness: 0.25,
          transparent: true,
          opacity: 0.66,
          flatShading: true,
        })
      );
      stoneMesh.scale.set(0.9, 1.35, 0.9);
      stoneMesh.position.y = 1.05;
      stoneMesh.visible = false;
      this.root.add(stoneMesh);
      this.attachments.petrifyShell = stoneMesh;

      // 6. Đóng băng (Ice Q)
      const iceMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.08, 0),
        new THREE.MeshStandardMaterial({
          color: 0xbcf2ff,
          emissive: 0x4cc7ff,
          emissiveIntensity: 0.55,
          roughness: 0.12,
          transparent: true,
          opacity: 0.58,
          flatShading: true,
        })
      );
      iceMesh.scale.set(0.88, 1.44, 0.88);
      iceMesh.position.y = 1.08;
      iceMesh.visible = false;
      this.root.add(iceMesh);
      this.attachments.freezeShell = iceMesh;

      // 7. Trói chân (Wood E)
      const vineGroup = new THREE.Group();
      const vineMat = new THREE.MeshStandardMaterial({
        color: 0x269952,
        emissive: 0x165e33,
        emissiveIntensity: 0.45,
        roughness: 0.6,
      });
      for (let i = 0; i < 3; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.54 - i * 0.05, 0.055, 6, 18), vineMat);
        coil.rotation.x = Math.PI / 2 + (i - 1) * 0.18;
        coil.position.y = 0.24 + i * 0.28;
        vineGroup.add(coil);
      }
      vineGroup.visible = false;
      this.root.add(vineGroup);
      this.attachments.vineSnare = vineGroup;
    }

    setAnimation(name, duration, comboIndex) {
      this.animState = name;
      this.animTimer = 0;
      this.animDuration = duration || 0.45;
      if (typeof comboIndex === 'number') this.comboIndex = comboIndex;
    }

    resetAnimation() {
      this.animState = 'idle';
      this.animTimer = 0;
      this.animDuration = 0.45;
    }

    dispose() {
      if (this.root && this.root.parent) {
        this.root.parent.remove(this.root);
      }
      if (!this.root) return;
      const disposedGeos = new Set();
      const disposedMats = new Set();
      this.root.traverse((child) => {
        if (child.geometry && !disposedGeos.has(child.geometry)) {
          child.geometry.dispose();
          disposedGeos.add(child.geometry);
        }
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (let i = 0; i < mats.length; i++) {
            const m = mats[i];
            if (m && !disposedMats.has(m)) {
              m.dispose();
              disposedMats.add(m);
            }
          }
        }
      });
    }

    getCenterWorldPos(outVec) {
      const v = outVec || new THREE.Vector3();
      v.set(this.root.position.x, this.root.position.y + 1.25, this.root.position.z);
      return v;
    }

    getWeaponTipWorldPos(outVec) {
      const v = outVec || new THREE.Vector3();
      if (this.parts.weaponR && this.parts.weaponR.userData.tipOffset) {
        v.copy(this.parts.weaponR.userData.tipOffset);
        this.parts.weaponR.localToWorld(v);
        return v;
      }
      if (this.parts.floatingTome) {
        this.parts.floatingTome.group.getWorldPosition(v);
        return v;
      }
      return this.getCenterWorldPos(v);
    }

    /**
     * Cập nhật hoạt ảnh võ học sắc nét (có thế đứng chiến đấu, lấy đà - ra đòn - thu chiêu, tóc/áo bay)
     */
    update(dt, elapsed, state) {
      const p = this.parts;
      const st = state || {};
      const frozen = !!(st.petrified || st.frozen);
      if (!frozen) {
        this.animTimer += dt;
      }
      const speedRatio = st.speedRatio || 0;

      if (
        (this.animState === 'attack' ||
          this.animState === 'castE' ||
          this.animState === 'castQ' ||
          this.animState === 'healQ') &&
        this.animTimer >= this.animDuration
      ) {
        this.animState = 'idle';
      }

      let bodyY = 0;
      let bodyPitch = 0;
      let bodyYaw = 0;
      let torsoYaw = 0;
      let torsoPitch = 0;
      let headYaw = 0;
      let shRX = -0.24;
      let shRZ = -0.18;
      let elRX = -0.42;
      let shLX = -0.16;
      let shLZ = 0.16;
      let elLX = -0.35;
      let hipLX = 0;
      let hipRX = 0;
      let kneeLX = 0;
      let kneeRX = 0;

      if (!frozen) {
        if (this.animState === 'defeat') {
          bodyY = -0.74;
          bodyPitch = 1.28;
          shRX = -0.65;
          shLX = -0.65;
          hipLX = -0.45;
          hipRX = -0.22;
        } else if (st.isDashing) {
          bodyY = -0.16;
          bodyPitch = 0.46;
          shRX = 0.85;
          shLX = 0.78;
          elRX = -0.22;
          elLX = -0.22;
          hipLX = -0.72;
          hipRX = 0.60;
          kneeLX = 0.50;
          kneeRX = 0.82;
        } else if (this.animState === 'attack') {
          const t = Math.min(1, this.animTimer / Math.max(0.08, this.animDuration));
          // Đường cong tốc độ võ học: lấy đà (0..0.28) -> quét cực nhanh (0.28..0.68) -> giữ đà thu chiêu
          const strike = t < 0.28
            ? -(t / 0.28) * 0.45
            : t < 0.68
            ? -0.45 + ((t - 0.28) / 0.40) * 1.45
            : 1.0 - ((t - 0.68) / 0.32) * 0.25;
          const impactArc = Math.sin(t * Math.PI);
          const c = this.comboIndex % 4;

          if (this.config.weaponType === 'tome' || this.config.weaponType === 'wood_staff') {
            torsoYaw = (c % 2 === 0 ? -0.42 : 0.42) * strike;
            shRX = -1.55 * impactArc - 0.25;
            shRZ = -0.35 * impactArc;
            elRX = -0.15;
            shLX = -1.05 * impactArc;
            bodyY = 0.08 * impactArc;
          } else if (this.config.weaponType === 'spear') {
            // Thương pháp: đâm thẳng tốc độ -> quét ngang -> liên hoàn đâm xuyên
            torsoYaw = c === 1 ? -0.95 * strike : -0.48 * strike;
            torsoPitch = 0.22 * impactArc;
            shRX = c === 1 ? -1.15 : -1.65 * impactArc - 0.12;
            shRZ = c === 1 ? -0.95 * strike : -0.15;
            elRX = -0.08;
            shLX = -1.05 * impactArc;
            hipLX = -0.38 * impactArc;
            hipRX = 0.32 * impactArc;
            kneeLX = 0.38 * impactArc;
          } else if (this.config.weaponType === 'hammer') {
            // Búa chiến: giơ cao nặng nề -> giáng sầm xuống tạo lực
            torsoPitch = c === 2 ? 0.42 * strike : 0.20 * strike;
            torsoYaw = c === 0 ? -0.95 * strike : c === 1 ? 0.95 * strike : 0;
            shRX = -2.45 + 2.85 * Math.max(0, strike);
            shLX = -2.10 + 2.45 * Math.max(0, strike);
            elRX = -0.20;
            bodyY = c === 2 ? 0.24 * Math.sin(t * Math.PI) : 0.06 * impactArc;
          } else if (this.config.weaponType === 'dual_blades') {
            // Song đao: chém chéo liên hoàn + xoay 360 độ ở đòn kết
            if (c === 3) {
              bodyYaw = t * Math.PI * 2;
              shRX = -1.2;
              shLX = -1.2;
              shRZ = -1.15;
              shLZ = 1.15;
              bodyY = 0.16 * impactArc;
            } else {
              torsoYaw = (c % 2 === 0 ? -0.92 : 0.92) * strike;
              shRX = c % 2 === 0 ? -2.0 + 2.5 * Math.max(0, strike) : -0.7;
              shLX = c % 2 === 1 ? -2.0 + 2.5 * Math.max(0, strike) : -0.7;
              shRZ = -0.65 * impactArc;
              shLZ = 0.65 * impactArc;
            }
          } else {
            // Kiếm / Trọng kiếm: chém chéo phải -> bổ ngược trái -> xoay 360 -> nhảy bổ dọc
            if (c === 2) {
              bodyYaw = t * Math.PI * 2;
              torsoPitch = 0.18;
              shRX = -1.35;
              shRZ = -1.05;
              elRX = -0.10;
              bodyY = 0.14 * impactArc;
            } else {
              torsoYaw = (c === 0 ? -1.05 : c === 1 ? 1.05 : 0) * strike;
              torsoPitch = (c === 3 ? 0.34 : 0.18) * impactArc;
              shRX = -2.35 + 2.85 * Math.max(0, strike);
              shRZ = (c === 1 ? 0.72 : -0.58) * impactArc;
              elRX = -0.14;
              shLX = -0.68 * impactArc;
              bodyY = c === 3 ? 0.28 * impactArc : 0.06 * impactArc;
            }
          }
        } else if (this.animState === 'castE' || this.animState === 'castQ' || this.animState === 'healQ') {
          const t = Math.min(1, this.animTimer / Math.max(0.1, this.animDuration));
          const raise = Math.sin(t * Math.PI);
          // Khi tung Chiêu Nộ (Q): nhân vật lơ lửng ngự khí lên không, hai tay dang/giơ cao uy nghiêm!
          bodyY = this.animState === 'castQ' || this.animState === 'healQ' ? 0.52 * raise : 0.12 * raise;
          shRX = -2.65 * raise - 0.22;
          shLX = -2.35 * raise - 0.22;
          shRZ = -0.32 * raise;
          shLZ = 0.32 * raise;
          elRX = -0.22;
          elLX = -0.22;
          torsoPitch = -0.18 * raise;
          hipLX = -0.18 * raise;
          hipRX = 0.26 * raise;
          kneeRX = 0.45 * raise;
        } else if (speedRatio > 0.08) {
          const stride = elapsed * (10.2 + speedRatio * 3.0);
          const s = Math.sin(stride);
          const c = Math.cos(stride);
          bodyY = Math.abs(c) * 0.09;
          bodyPitch = 0.16 * speedRatio;
          hipLX = s * 0.78;
          hipRX = -s * 0.78;
          kneeLX = Math.max(0, -c) * 0.74;
          kneeRX = Math.max(0, c) * 0.74;
          shRX = -s * 0.58 - 0.22;
          shLX = s * 0.58 - 0.22;
          elRX = -0.52;
          elLX = -0.52;
          torsoYaw = s * 0.18;
        } else {
          // Thế đứng chiến đấu Tiên Hiệp đầy khí chất (hơi nghiêng vai giữ vũ khí sẵn sàng)
          const breathe = Math.sin(elapsed * 2.4);
          bodyY = breathe * 0.032;
          torsoYaw = -0.22;
          headYaw = 0.20;
          shRX = -0.32 + breathe * 0.05;
          shRZ = -0.22;
          elRX = -0.52;
          shLX = -0.18 - breathe * 0.04;
          shLZ = 0.20;
          elLX = -0.45;
          hipLX = -0.10;
          hipRX = 0.12;
          kneeLX = 0.14;
          kneeRX = 0.16;
        }
      }

      if (!frozen) {
        const k = Math.min(1, dt * 18);
        p.body.position.y += (bodyY - p.body.position.y) * k;
        p.body.rotation.x += (bodyPitch - p.body.rotation.x) * k;
        p.body.rotation.y = bodyYaw !== 0 ? bodyYaw : p.body.rotation.y * (1 - k);
        p.torso.rotation.y += (torsoYaw - p.torso.rotation.y) * k;
        p.torso.rotation.x += (torsoPitch - p.torso.rotation.x) * k;
        p.head.rotation.y += (headYaw - p.head.rotation.y) * k;
        p.shoulderR.rotation.x += (shRX - p.shoulderR.rotation.x) * k;
        p.shoulderR.rotation.z += (shRZ - p.shoulderR.rotation.z) * k;
        p.elbowR.rotation.x += (elRX - p.elbowR.rotation.x) * k;
        p.shoulderL.rotation.x += (shLX - p.shoulderL.rotation.x) * k;
        p.shoulderL.rotation.z += (shLZ - p.shoulderL.rotation.z) * k;
        p.elbowL.rotation.x += (elLX - p.elbowL.rotation.x) * k;
        p.hipL.rotation.x += (hipLX - p.hipL.rotation.x) * k;
        p.hipR.rotation.x += (hipRX - p.hipR.rotation.x) * k;
        p.kneeL.rotation.x += (kneeLX - p.kneeL.rotation.x) * k;
        p.kneeR.rotation.x += (kneeRX - p.kneeR.rotation.x) * k;
      }

      // Áo choàng 2 đốt, đuôi tóc dài & dải lụa tu tiên bay theo gió
      if (!frozen) {
        const windBoost = this.animState === 'castQ' || this.animState === 'healQ' ? 0.45 : 0;
        const flutter = 0.18 + speedRatio * 0.44 + (st.isDashing ? 0.52 : 0) + windBoost;
        p.cloak.rotation.x = flutter + Math.sin(elapsed * 4.8) * 0.07;
        if (p.cloakLower) {
          p.cloakLower.rotation.x = 0.12 + speedRatio * 0.28 + Math.sin(elapsed * 5.6 - 0.8) * 0.10;
        }
        if (p.hairTail) {
          p.hairTail.rotation.x = 0.15 + speedRatio * 0.55 + (st.isDashing ? 0.55 : 0) + Math.sin(elapsed * 4.2) * 0.08;
        }
        if (p.backRobe) {
          p.backRobe.rotation.x = 0.16 + speedRatio * 0.30 + Math.sin(elapsed * 5.0) * 0.05;
        }
        if (p.ribbons.length) {
          p.ribbons[0].rotation.z = Math.sin(elapsed * 2.8) * 0.10;
          p.ribbons[0].position.y = 0.24 + Math.sin(elapsed * 3.4) * 0.05;
        }
        if (p.backHalo) {
          p.backHalo.rotation.z = elapsed * 1.15;
        }
      }

      // Sách Ma Pháp bay lơ lửng
      if (p.floatingTome) {
        const tome = p.floatingTome;
        const hidePersonalTome = !!(st.hasHealPillar && this.role === 'heal');
        tome.group.visible = !hidePersonalTome;
        if (!hidePersonalTome && !frozen) {
          const targetX = 0.68 + Math.cos(elapsed * 1.6) * 0.08;
          const targetY = 1.54 + Math.sin(elapsed * 2.5) * 0.12;
          const targetZ = 0.26 + Math.sin(elapsed * 1.6) * 0.08;
          tome.group.position.x += (targetX - tome.group.position.x) * Math.min(1, dt * 8);
          tome.group.position.y += (targetY - tome.group.position.y) * Math.min(1, dt * 8);
          tome.group.position.z += (targetZ - tome.group.position.z) * Math.min(1, dt * 8);
          tome.group.rotation.y = Math.sin(elapsed * 1.4) * 0.35;
          tome.leftWing.rotation.y = 0.42 + Math.sin(elapsed * 3) * 0.12;
          tome.rightWing.rotation.y = -0.42 - Math.sin(elapsed * 3) * 0.12;
          tome.halo.rotation.z = elapsed * 1.8;
        }
      }

      // === CẬP NHẬT HÀO QUANG & TRẠNG THÁI ===
      const hasShield = !!st.hasShield;
      this.attachments.geoShield.visible = hasShield;
      if (hasShield) {
        this.attachments.geoShield.rotation.y = elapsed * 0.75;
        this.attachments.geoShield.rotation.x = Math.sin(elapsed * 0.9) * 0.2;
      }

      const hasOrbs = !!st.hasWaterOrbs;
      this.attachments.waterOrbs.group.visible = hasOrbs;
      if (hasOrbs) {
        const orbs = this.attachments.waterOrbs.orbs;
        for (let i = 0; i < 4; i++) {
          const a = elapsed * 2.6 + (i * Math.PI) / 2;
          orbs[i].position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.44, -0.15 + Math.sin(a * 2) * 0.08);
        }
      }

      const hasAtkBuff = !!st.hasAtkBuffGlow;
      this.attachments.atkBuffAura.group.visible = hasAtkBuff;
      if (hasAtkBuff) {
        const emb = this.attachments.atkBuffAura;
        const arr = emb.emberGeo.attributes.position.array;
        for (let i = 0; i < emb.emberCount; i++) {
          arr[i * 3 + 1] += dt * (1.4 + (i % 4) * 0.35);
          if (arr[i * 3 + 1] > 2.2) arr[i * 3 + 1] = 0.05;
        }
        emb.emberGeo.attributes.position.needsUpdate = true;
        emb.group.rotation.y = elapsed * 1.4;

        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 9.0);
        if (this.primaryMat) {
          this.primaryMat.emissive.setHex(0xe80d00);
          this.primaryMat.emissiveIntensity = 0.55 + pulse * 0.45;
        }
        if (this.secondaryMat) {
          this.secondaryMat.emissive.setHex(0xc40800);
          this.secondaryMat.emissiveIntensity = 0.35 + pulse * 0.25;
        }
        this._atkBuffEmissiveActive = true;
      } else if (this._atkBuffEmissiveActive) {
        if (this.primaryMat) {
          this.primaryMat.emissive.copy(this._basePrimaryEmissive);
          this.primaryMat.emissiveIntensity = this._basePrimaryEmissiveIntensity;
        }
        if (this.secondaryMat) {
          this.secondaryMat.emissive.copy(this._baseSecondaryEmissive);
          this.secondaryMat.emissiveIntensity = this._baseSecondaryEmissiveIntensity;
        }
        this._atkBuffEmissiveActive = false;
      }

      if (this.attachments.fireBladeAura) {
        const onFire = !!st.hasFireBlade;
        this.attachments.fireBladeAura.visible = onFire;
        if (onFire) {
          const pulse = 1.0 + Math.sin(elapsed * 18) * 0.16;
          this.attachments.fireBladeAura.scale.set(pulse, 1.0, pulse);
          this.attachments.fireBladeAura.rotation.y = elapsed * 8.0;
        }
      }

      const hasLightning = !!st.hasLightningSpeed;
      this.attachments.lightningAura.group.visible = hasLightning;
      if (hasLightning) {
        const arcs = this.attachments.lightningAura.arcs;
        for (let i = 0; i < arcs.length; i++) {
          arcs[i].rotation.z = elapsed * (6.5 + i * 2.2);
          arcs[i].rotation.y = elapsed * (3.2 - i * 1.5);
        }
      }

      if (this.attachments.goldenFireAura) {
        const showGold = !!st.goldenFireAura;
        this.attachments.goldenFireAura.visible = showGold;
        if (showGold) {
          const pGold = 1 + Math.sin(elapsed * 12) * 0.08;
          this.attachments.goldenFireAura.scale.set(0.95 * pGold, 1.45 * pGold, 0.95 * pGold);
        }
      }
      if (this.attachments.whiteIceAura) {
        const showWhite = !!st.whiteIceAura;
        this.attachments.whiteIceAura.visible = showWhite;
        if (showWhite) {
          const pW = 1 + Math.sin(elapsed * 10) * 0.08;
          this.attachments.whiteIceAura.scale.set(0.95 * pW, 1.45 * pW, 0.95 * pW);
        }
      }

      this.attachments.petrifyShell.visible = !!st.petrified;
      this.attachments.freezeShell.visible = !!st.frozen;
      this.attachments.vineSnare.visible = !!st.rooted;
    }
  }

  Game.Models = {
    createArena,
    createCharacterModel: (charConfig, isBot) => new CharacterRig(charConfig, isBot),
    createMagicCircleTexture,
    createSoftGlowTexture,
  };
})(window);
