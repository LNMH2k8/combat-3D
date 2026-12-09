/**
 * js/vfx.js
 * Hệ thống Hiệu Ứng 3D Sắc Nét (High-Craft Procedural VFX):
 * - Chân Long 3D điêu khắc chi tiết (đầu rồng có hàm dưới há gầm, răng nanh, mắt sáng, sừng nhánh,
 *   râu rồng, bờm vây, thân 22 đốt có vây lưng, 4 móng vuốt & đuôi quạt) bay lượn uốn éo theo đường
 *   cong 3D thực (world-space path-following spine)!
 * - Vệt chém bán nguyệt vát nhọn 2 lớp, Kiếm Khí Lửa, Lốc Sét, Sóng Thần, Thiên Thạch cháy khí quyển,
 *   Cột Băng tinh thể đa trụ, Cổ Thụ Linh Khí tỏa mưa lá kiếm xanh ngọc, Pháp Trận & Cột Ánh Sáng.
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  /**
   * Tạo geometry vệt chém bán nguyệt vát nhọn 2 đầu (mũi hướng +Z trong mặt phẳng XZ)
   */
  function createTaperedCrescentGeometry(innerR, outerR, arcAngle, steps) {
    const n = steps || 20;
    const half = arcAngle * 0.5;
    const shape = new THREE.Shape();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = -half + t * arcAngle;
      const thickness = Math.sin(t * Math.PI);
      const r = innerR + (outerR - innerR) * (0.25 + 0.75 * thickness);
      const x = Math.sin(a) * r;
      const y = Math.cos(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    for (let i = n; i >= 0; i--) {
      const t = i / n;
      const a = -half + t * arcAngle;
      const thickness = Math.sin(t * Math.PI);
      const r = innerR + (outerR - innerR) * (0.25 * (1 - thickness));
      const x = Math.sin(a) * r;
      const y = Math.cos(a) * r;
      shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape, 1);
    geo.rotateX(Math.PI / 2);
    geo.userData._shared = true;
    return geo;
  }

  /**
   * Tạo geometry lá kiếm xanh ngọc dùng chung (mũi hướng +Z, chuôi hướng -Z, nằm trong mặt phẳng XZ)
   */
  function createLeafBladeGeometry() {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.78);
    shape.quadraticCurveTo(0.24, 0.18, 0, -0.60);
    shape.quadraticCurveTo(-0.24, 0.18, 0, 0.78);
    const geo = new THREE.ShapeGeometry(shape, 10);
    geo.rotateX(Math.PI / 2);
    geo.userData._shared = true;
    return geo;
  }

  function createLeafSpineGeometry() {
    const geo = new THREE.OctahedronGeometry(0.11, 0);
    geo.scale(0.38, 0.32, 5.6);
    geo.translate(0, 0, 0.06);
    geo.userData._shared = true;
    return geo;
  }

  /**
   * ============================================================================
   * CHÂN LONG PHƯƠNG ĐÔNG 3D (Sculpted Eastern Dragon with True 3D Path-Following Spine)
   * Có đầu rồng sắc nét (hàm há gầm, răng nanh, mắt phát sáng, sừng nhánh hươu, râu rồng, bờm vây),
   * thân uốn lượn 20 đốt bám theo đường bay thực tế, vây lưng chạy dọc sống, 4 chân móng vuốt & đuôi quạt.
   * ============================================================================
   */
  class EasternDragon {
    constructor(opts) {
      const primaryColor = opts.primaryColor || 0xff3b14;
      const bellyColor = opts.bellyColor || 0xffd15c;
      const eyeColor = opts.eyeColor || 0xfff8b0;
      const hornColor = opts.hornColor || 0xffe49e;
      this.rainbow = !!opts.rainbow;
      this.baseScale = opts.scale || 1.0;
      this.segmentCount = opts.segmentCount || 20;
      this.segSpacing = (opts.segSpacing || 0.44) * this.baseScale;
      const RAINBOW_7 = [0xff2a2a, 0xff8c1a, 0xffe629, 0x2be65c, 0x1aa8ff, 0x5252ff, 0xc23bff];
      const rainbowMats = this.rainbow
        ? RAINBOW_7.map((c) => new THREE.MeshStandardMaterial({
            color: c,
            emissive: c,
            emissiveIntensity: 0.95,
            roughness: 0.2,
            metalness: 0.3,
          }))
        : null;

      this.root = new THREE.Group();
      this._scale = 1.0;
      this._initialized = false;
      this._spinePoints = [];
      this._tmpLook = new THREE.Vector3();
      this._tmpDir = new THREE.Vector3();
      this._tmpSide = new THREE.Vector3();
      this._tmpUp = new THREE.Vector3(0, 1, 0);

      // Vật liệu rồng nổi khối có ánh sáng nội tại sắc nét (không bị bệt trắng)
      const scaleMat = new THREE.MeshStandardMaterial({
        color: primaryColor,
        emissive: primaryColor,
        emissiveIntensity: 0.72,
        roughness: 0.28,
        metalness: 0.35,
      });
      const darkRidgeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(primaryColor).multiplyScalar(0.55),
        emissive: primaryColor,
        emissiveIntensity: 0.38,
        roughness: 0.32,
        metalness: 0.45,
      });
      const bellyMat = new THREE.MeshStandardMaterial({
        color: bellyColor,
        emissive: bellyColor,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.25,
      });
      const hornMat = new THREE.MeshStandardMaterial({
        color: hornColor,
        emissive: hornColor,
        emissiveIntensity: 0.45,
        roughness: 0.24,
        metalness: 0.65,
      });
      const eyeMat = new THREE.MeshBasicMaterial({ color: eyeColor });
      const fangMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const finMat = new THREE.MeshBasicMaterial({
        color: bellyColor,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
      });

      const s = this.baseScale;

      // === 1. ĐẦU RỒNG ĐIÊU KHẮC SẮC NÉT (Mũi hướng +Z) ===
      this.headGroup = new THREE.Group();

      // Hộp sọ thuôn góc cạnh & gò má rồng
      const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 * s, 0), scaleMat);
      cranium.scale.set(1.05, 0.82, 1.22);
      cranium.position.set(0, 0.08 * s, -0.08 * s);
      this.headGroup.add(cranium);

      // Mõm trên vát thuôn sắc sảo + sống mũi nổi + chóp mũi loe
      const upperSnout = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.30 * s, 0.96 * s, 6), scaleMat);
      upperSnout.rotation.x = Math.PI / 2;
      upperSnout.scale.set(1.05, 1.0, 0.68);
      upperSnout.position.set(0, 0.05 * s, 0.66 * s);
      this.headGroup.add(upperSnout);

      const noseBridge = new THREE.Mesh(new THREE.ConeGeometry(0.13 * s, 0.92 * s, 4), darkRidgeMat);
      noseBridge.rotation.x = Math.PI / 2;
      noseBridge.position.set(0, 0.19 * s, 0.62 * s);
      this.headGroup.add(noseBridge);

      const snoutTip = new THREE.Mesh(new THREE.DodecahedronGeometry(0.20 * s, 0), scaleMat);
      snoutTip.scale.set(1.15, 0.72, 0.85);
      snoutTip.position.set(0, 0.06 * s, 1.14 * s);
      this.headGroup.add(snoutTip);

      // Nanh hàm trên sắc nhọn
      [-1, 1].forEach((side) => {
        const fang1 = new THREE.Mesh(new THREE.ConeGeometry(0.052 * s, 0.28 * s, 5), fangMat);
        fang1.rotation.x = Math.PI;
        fang1.position.set(side * 0.17 * s, -0.18 * s, 1.04 * s);
        const fang2 = new THREE.Mesh(new THREE.ConeGeometry(0.042 * s, 0.20 * s, 5), fangMat);
        fang2.rotation.x = Math.PI;
        fang2.position.set(side * 0.19 * s, -0.15 * s, 0.72 * s);
        this.headGroup.add(fang1, fang2);
      });

      // Hàm dưới có khớp mở ra gầm thét + lõi linh lực phát sáng trong họng!
      this.jawPivot = new THREE.Group();
      this.jawPivot.position.set(0, -0.12 * s, 0.06 * s);
      const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.40 * s, 0.18 * s, 0.96 * s), bellyMat);
      lowerJaw.position.set(0, -0.06 * s, 0.50 * s);
      this.jawPivot.add(lowerJaw);
      [-1, 1].forEach((side) => {
        const lFang = new THREE.Mesh(new THREE.ConeGeometry(0.044 * s, 0.22 * s, 5), fangMat);
        lFang.position.set(side * 0.14 * s, 0.10 * s, 0.88 * s);
        this.jawPivot.add(lFang);
      });
      this.headGroup.add(this.jawPivot);

      const mouthCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.22 * s, 10, 8),
        new THREE.MeshBasicMaterial({ color: eyeColor })
      );
      mouthCore.position.set(0, -0.06 * s, 0.42 * s);
      this.headGroup.add(mouthCore);

      // Cung mày dữ tợn & Đôi mắt rồng phát sáng rực rỡ dễ nhìn từ xa
      [-1, 1].forEach((side) => {
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24 * s, 0.10 * s, 0.44 * s), darkRidgeMat);
        brow.position.set(side * 0.30 * s, 0.28 * s, 0.22 * s);
        brow.rotation.z = -side * 0.32;
        brow.rotation.y = side * 0.18;

        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 10, 8), eyeMat);
        eye.scale.set(0.65, 0.85, 1.35);
        eye.position.set(side * 0.34 * s, 0.16 * s, 0.24 * s);
        this.headGroup.add(brow, eye);
      });

      // Cặp sừng rồng phân nhánh kiểu Chân Long Phương Đông (CatmullRomCurve3 + TubeGeometry)
      [-1, 1].forEach((side) => {
        const mainHornCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.22 * s, 0.28 * s, -0.18 * s),
          new THREE.Vector3(side * 0.42 * s, 0.68 * s, -0.68 * s),
          new THREE.Vector3(side * 0.56 * s, 0.96 * s, -1.32 * s),
          new THREE.Vector3(side * 0.48 * s, 1.24 * s, -1.78 * s),
        ]);
        const mainHorn = new THREE.Mesh(
          new THREE.TubeGeometry(mainHornCurve, 12, 0.068 * s, 6, false),
          hornMat
        );
        const branchCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.42 * s, 0.68 * s, -0.68 * s),
          new THREE.Vector3(side * 0.72 * s, 1.02 * s, -0.94 * s),
          new THREE.Vector3(side * 0.86 * s, 1.28 * s, -1.10 * s),
        ]);
        const branchHorn = new THREE.Mesh(
          new THREE.TubeGeometry(branchCurve, 8, 0.042 * s, 5, false),
          hornMat
        );
        this.headGroup.add(mainHorn, branchHorn);
      });

      // Hai sợi râu rồng thanh mảnh uốn lượn dài phía trước mõm
      this.whiskers = [];
      [-1, 1].forEach((side) => {
        const wCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.20 * s, 0.02 * s, 1.04 * s),
          new THREE.Vector3(side * 0.56 * s, -0.05 * s, 0.58 * s),
          new THREE.Vector3(side * 0.82 * s, 0.14 * s, -0.15 * s),
          new THREE.Vector3(side * 0.96 * s, -0.08 * s, -0.88 * s),
        ]);
        const whisker = new THREE.Mesh(
          new THREE.TubeGeometry(wCurve, 12, 0.017 * s, 5, false),
          hornMat
        );
        this.headGroup.add(whisker);
        this.whiskers.push(whisker);
      });

      // Bờm rồng & vây má xòe rộng sau đầu tạo thần thái uy mãnh
      for (let m = 0; m < 7; m++) {
        const a = ((m / 6) - 0.5) * Math.PI * 1.35;
        const maneBlade = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.72 * s, 4), finMat);
        maneBlade.position.set(Math.sin(a) * 0.44 * s, Math.cos(a) * 0.36 * s + 0.06 * s, -0.46 * s);
        maneBlade.rotation.x = -Math.PI * 0.42;
        maneBlade.rotation.z = -a * 0.85;
        this.headGroup.add(maneBlade);
      }

      this.root.add(this.headGroup);

      // === 2. THÂN RỒNG UỐN LƯỢN (20 đốt bám theo đường cong thực, có vây lưng, bụng sáng & 4 móng vuốt) ===
      this.segments = [];
      for (let i = 0; i < this.segmentCount; i++) {
        const t = i / (this.segmentCount - 1);
        // Cổ thon -> ngực nở -> thân dài mềm mại -> đuôi vuốt nhọn
        const profile = t < 0.14
          ? 0.76 + (t / 0.14) * 0.24
          : Math.pow(1 - (t - 0.14) / 0.86, 0.62) * 0.92 + 0.14;
        const r = 0.40 * s * profile;

        const segGroup = new THREE.Group();

        // Đốt vảy lưng bọc tròn thuôn dọc theo trục Z (hỗ trợ 7 sắc cầu vồng)
        const segScaleMat = rainbowMats ? rainbowMats[i % 7] : (i % 2 === 0 ? scaleMat : darkRidgeMat);
        const segFinMat = rainbowMats ? rainbowMats[(i + 2) % 7] : finMat;
        const bodyShell = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), segScaleMat);
        bodyShell.scale.set(0.92, 0.82, 1.65);
        segGroup.add(bodyShell);

        // Bụng rồng phát sáng tương phản
        const bellyPlate = new THREE.Mesh(new THREE.SphereGeometry(r * 0.78, 8, 6), bellyMat);
        bellyPlate.scale.set(0.86, 0.52, 1.55);
        bellyPlate.position.y = -r * 0.34;
        segGroup.add(bellyPlate);

        // Vây lưng rồng sắc nhọn chạy dọc sống lưng
        const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(r * 0.26, r * 1.45, 4), segFinMat);
        dorsalFin.position.set(0, r * 0.92, -r * 0.22);
        dorsalFin.rotation.x = -0.52;
        segGroup.add(dorsalFin);

        // 4 Chân Rồng có 3 móng vuốt sắc (tại đốt 4 và đốt 12)
        if (i === 4 || i === 12) {
          [-1, 1].forEach((side) => {
            const leg = new THREE.Group();
            leg.position.set(side * r * 0.85, -r * 0.25, 0);
            const upperLeg = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.26, r * 0.20, r * 1.15, 6), scaleMat);
            upperLeg.rotation.z = side * 0.75;
            upperLeg.rotation.x = -0.45;
            upperLeg.position.set(side * r * 0.42, -r * 0.35, -r * 0.20);
            leg.add(upperLeg);
            // 3 móng vuốt vàng sáng
            for (let c = -1; c <= 1; c++) {
              const claw = new THREE.Mesh(new THREE.ConeGeometry(r * 0.08, r * 0.48, 4), hornMat);
              claw.position.set(side * r * 0.85 + c * r * 0.14, -r * 0.78, -r * 0.35 + c * r * 0.08);
              claw.rotation.x = Math.PI * 0.78;
              claw.rotation.z = side * 0.35;
              leg.add(claw);
            }
            segGroup.add(leg);
          });
        }

        // Đuôi lửa / vây đuôi thon gọn liền mạch ở đốt cuối
        if (i === this.segmentCount - 1) {
          for (let f = -1; f <= 1; f++) {
            const len = (f === 0 ? 0.92 : 0.66) * s;
            const tailBlade = new THREE.Mesh(new THREE.ConeGeometry(0.075 * s, len, 4), f === 0 ? scaleMat : finMat);
            tailBlade.rotation.x = -Math.PI * 0.5;
            tailBlade.rotation.z = f * 0.24;
            tailBlade.position.set(f * 0.06 * s, 0, -len * 0.52);
            segGroup.add(tailBlade);
          }
        }

        this.root.add(segGroup);
        this.segments.push(segGroup);
      }

      // Khởi tạo mảng điểm lịch sử quỹ đạo cho thân uốn lượn
      for (let i = 0; i <= this.segmentCount; i++) {
        this._spinePoints.push(new THREE.Vector3());
      }
    }

    /**
     * Đặt lại chuỗi đốt thân theo hướng khởi đầu mượt mà (tránh giật frame đầu tiên)
     */
    initAt(headPos, forwardDir) {
      const dir = forwardDir && forwardDir.lengthSq() > 0.0001
        ? forwardDir.clone().normalize()
        : new THREE.Vector3(0, 0, 1);
      const spacing = this.segSpacing * this._scale;
      for (let i = 0; i < this._spinePoints.length; i++) {
        this._spinePoints[i].copy(headPos).addScaledVector(dir, -i * spacing);
      }
      this._initialized = true;
    }

    /**
     * Cập nhật vị trí đầu & kéo toàn bộ 20 đốt thân uốn lượn tự nhiên theo đúng đường bay 3D!
     */
    updatePose(headPos, lookTarget, scaleMultiplier, time, jawOpen) {
      this._scale = scaleMultiplier || 1.0;
      const spacing = this.segSpacing * this._scale;

      if (!this._initialized) {
        const initFwd = this._tmpDir.subVectors(lookTarget, headPos);
        this.initAt(headPos, initFwd);
      }

      // 1. Cập nhật đầu rồng
      this._spinePoints[0].copy(headPos);
      this.headGroup.position.copy(headPos);
      this.headGroup.scale.setScalar(this._scale);
      this.headGroup.lookAt(lookTarget);

      // Hàm dưới mở gầm + râu rồng rung nhẹ
      this.jawPivot.rotation.x = (jawOpen !== undefined ? jawOpen : 0.36) + Math.sin(time * 11) * 0.06;
      if (this.whiskers.length === 2) {
        this.whiskers[0].rotation.z = Math.sin(time * 9) * 0.10;
        this.whiskers[1].rotation.z = -Math.sin(time * 9) * 0.10;
      }

      // 2. Kéo chuỗi đốt thân theo thuật toán FABRIK / Follow-the-Leader + sóng uốn thân rồng sin()
      for (let i = 1; i < this._spinePoints.length; i++) {
        const prev = this._spinePoints[i - 1];
        const curr = this._spinePoints[i];
        this._tmpDir.subVectors(curr, prev);
        const d = this._tmpDir.length();
        if (d > 0.0001) {
          this._tmpDir.multiplyScalar(spacing / d);
          curr.copy(prev).add(this._tmpDir);
        } else {
          curr.copy(prev).add(new THREE.Vector3(0, 0, -spacing));
        }

        // Đặt đốt thân kèm độ uốn sóng ngang S-curve mượt mà
        const seg = this.segments[i - 1];
        this._tmpSide.crossVectors(this._tmpDir, this._tmpUp);
        if (this._tmpSide.lengthSq() < 0.001) {
          this._tmpSide.set(1, 0, 0);
        } else {
          this._tmpSide.normalize();
        }
        const waveAmp = 0.16 * this.baseScale * this._scale * Math.min(1, i / 4);
        const waveOffset = Math.sin(time * 10.5 - i * 0.55) * waveAmp;
        seg.position.copy(curr).addScaledVector(this._tmpSide, waveOffset);
        seg.scale.setScalar(this._scale);
        seg.lookAt(prev);
      }
    }

    setVisible(vis) {
      this.root.visible = !!vis;
    }
  }

  /**
   * Tạo đường sét gãy khúc (Lightning Bolt Line) giữa 2 điểm trong không gian 3D
   */
  function createLightningBoltLine(startPos, endPos, colorInt, jitter, steps) {
    const pts = [];
    const n = steps || 8;
    const j = jitter || 0.7;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = new THREE.Vector3().lerpVectors(startPos, endPos, t);
      if (i > 0 && i < n) {
        p.x += (Math.random() - 0.5) * j;
        p.y += (Math.random() - 0.5) * j * 0.6;
        p.z += (Math.random() - 0.5) * j;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: colorInt,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
    });
    return new THREE.Line(geo, mat);
  }

  class VFXManager {
    constructor(scene, floatingLayerEl) {
      this.scene = scene;
      this.floatingLayer = floatingLayerEl;
      this.effects = [];
      this.floatingTexts = [];
      this._projVec = new THREE.Vector3();
      this._tmpVec = new THREE.Vector3();
      this._tmpDir = new THREE.Vector3();
      this._glowTex = Game.Models.createSoftGlowTexture();
      this._circleTex = Game.Models.createMagicCircleTexture();
      this._leafBladeGeo = createLeafBladeGeometry();
      this._leafSpineGeo = createLeafSpineGeometry();
      this._slashOuterGeo = createTaperedCrescentGeometry(0.95, 2.15, Math.PI * 0.88, 22);
      this._slashCoreGeo = createTaperedCrescentGeometry(1.22, 1.88, Math.PI * 0.78, 18);
      this._waveOuterGeo = createTaperedCrescentGeometry(0.75, 1.65, Math.PI * 0.86, 20);
      this._waveCoreGeo = createTaperedCrescentGeometry(1.02, 1.48, Math.PI * 0.74, 16);
    }

    _add(effect) {
      this.effects.push(effect);
      return effect;
    }

    _disposeObject(obj) {
      if (!obj) return;
      if (obj.parent) obj.parent.remove(obj);
      const disposedGeos = new Set();
      const disposedMats = new Set();
      obj.traverse((child) => {
        if (child.geometry && !child.geometry.userData._shared && !disposedGeos.has(child.geometry)) {
          child.geometry.dispose();
          disposedGeos.add(child.geometry);
        }
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (m && !m.userData._shared && !disposedMats.has(m)) {
              m.dispose();
              disposedMats.add(m);
            }
          });
        }
      });
    }

    /**
     * Hiển thị Floating Combat Text
     */
    spawnFloatingText(worldPos, text, kind, colorHex) {
      if (!this.floatingLayer) return;
      const el = document.createElement('div');
      el.className = 'float-dmg ' + (kind || 'normal');
      el.textContent = text;
      if (colorHex && kind !== 'heal' && kind !== 'shield') {
        el.style.color = colorHex;
      }
      this.floatingLayer.appendChild(el);

      const basePos = new THREE.Vector3(worldPos.x || 0, worldPos.y || 0, worldPos.z || 0);
      this.floatingTexts.push({
        el,
        worldPos: basePos.add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 0.9,
            1.7 + Math.random() * 0.5,
            (Math.random() - 0.5) * 0.9
          )
        ),
        age: 0,
        duration: kind === 'heavy' ? 1.15 : 0.9,
        riseSpeed: kind === 'heavy' ? 2.4 : 1.9,
      });
    }

    /**
     * Vụ nổ hạt bụi sáng
     */
    spawnParticleBurst(pos, colorInt, count, speed, size, life) {
      const n = count || 18;
      const spd = speed || 6.5;
      const maxLife = life || 0.55;
      const positions = new Float32Array(n * 3);
      const velocities = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        positions[i * 3] = pos.x;
        positions[i * 3 + 1] = pos.y;
        positions[i * 3 + 2] = pos.z;
        const a = Math.random() * Math.PI * 2;
        const elev = (Math.random() - 0.2) * Math.PI;
        const v = spd * (0.45 + Math.random() * 0.85);
        velocities[i * 3] = Math.cos(a) * Math.cos(elev) * v;
        velocities[i * 3 + 1] = Math.abs(Math.sin(elev)) * v + 1.2;
        velocities[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * v;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        map: this._glowTex,
        color: colorInt,
        size: size || 0.55,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pts = new THREE.Points(geo, mat);
      this.scene.add(pts);

      return this._add({
        obj: pts,
        age: 0,
        duration: maxLife,
        update(dt) {
          const arr = geo.attributes.position.array;
          for (let i = 0; i < n; i++) {
            arr[i * 3] += velocities[i * 3] * dt;
            arr[i * 3 + 1] += velocities[i * 3 + 1] * dt;
            arr[i * 3 + 2] += velocities[i * 3 + 2] * dt;
            velocities[i * 3 + 1] -= 9.5 * dt;
          }
          geo.attributes.position.needsUpdate = true;
          mat.opacity = Math.max(0, 1 - this.age / this.duration);
        },
      });
    }

    /**
     * Sóng xung kích lan rộng trên mặt đất
     */
    spawnShockwave(pos, colorInt, maxRadius, duration) {
      const geo = new THREE.RingGeometry(0.45, 0.92, 32);
      const mat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, 0.08, pos.z);
      this.scene.add(ring);

      return this._add({
        obj: ring,
        age: 0,
        duration: duration || 0.45,
        update() {
          const t = Math.min(1, this.age / this.duration);
          const s = 0.6 + t * (maxRadius || 5.0);
          ring.scale.setScalar(s);
          mat.opacity = (1 - t) * 0.85;
        },
      });
    }

    /**
     * Lóe sáng linh khí khi chuyển đổi nhân vật (Phím 1-4)
     */
    spawnSwitchBurst(pos, colorInt) {
      const group = new THREE.Group();
      group.position.set(pos.x, 0.05, pos.z);
      const colMat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.34,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.05, 3.4, 16, 1, true), colMat);
      col.position.y = 1.7;
      group.add(col);
      this.scene.add(group);

      this.spawnShockwave(pos, colorInt, 3.2, 0.38);
      this.spawnParticleBurst(new THREE.Vector3(pos.x, 1.1, pos.z), colorInt, 20, 5.5, 0.48, 0.45);

      return this._add({
        obj: group,
        age: 0,
        duration: 0.42,
        update() {
          const t = this.age / this.duration;
          col.scale.set(1 + t * 0.7, 1 + t * 0.5, 1 + t * 0.7);
          colMat.opacity = (1 - t) * 0.34;
        },
      });
    }

    /**
     * Vệt linh khí khi Lướt/Né (Dash)
     */
    spawnDashTrail(pos, yaw, colorInt) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 6, 18), ringMat);
      ring.position.set(pos.x, 1.05, pos.z);
      ring.rotation.y = yaw;
      this.scene.add(ring);

      return this._add({
        obj: ring,
        age: 0,
        duration: 0.3,
        update() {
          const t = this.age / this.duration;
          ring.scale.setScalar(1 + t * 1.1);
          ringMat.opacity = (1 - t) * 0.65;
        },
      });
    }

    /**
     * Vệt chém bán nguyệt vát nhọn 2 lớp sắc nét cho đòn đánh thường cận chiến
     */
    spawnSlashArc(pos, yaw, colorInt, secondaryInt, scale, comboIdx) {
      const group = new THREE.Group();
      group.position.set(pos.x, 1.25, pos.z);
      group.rotation.y = yaw;

      const outerMat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: secondaryInt || 0xfff4d2,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const s = scale || 1.0;
      const outerArc = new THREE.Mesh(this._slashOuterGeo, outerMat);
      outerArc.scale.setScalar(s);
      const coreArc = new THREE.Mesh(this._slashCoreGeo, coreMat);
      coreArc.scale.setScalar(s);
      coreArc.position.y = 0.02;

      const tilt = comboIdx % 4 === 0 ? 0.38 : comboIdx % 4 === 1 ? -0.38 : comboIdx % 4 === 2 ? 0.04 : 1.35;
      group.rotation.z = tilt;
      group.add(outerArc, coreArc);
      this.scene.add(group);

      return this._add({
        obj: group,
        age: 0,
        duration: 0.24,
        update(dt) {
          const t = this.age / this.duration;
          group.rotation.y += dt * (comboIdx % 2 === 0 ? 5.6 : -5.6);
          const grow = 1 + t * 0.32;
          outerArc.scale.setScalar(s * grow);
          coreArc.scale.setScalar(s * grow);
          outerMat.opacity = (1 - t) * 0.88;
          coreMat.opacity = (1 - t) * 0.95;
        },
      });
    }

    /**
     * Tia linh lực khóa mục tiêu (hỗ trợ scale 3x cho DPS)
     */
    spawnRangedBolt(startPos, targetGetter, colorInt, secondaryInt, speed, onHit, scale) {
      const s = scale || 1.0;
      const group = new THREE.Group();
      group.position.copy(startPos);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22 * s, 1),
        new THREE.MeshBasicMaterial({ color: secondaryInt || 0xffffff })
      );
      core.scale.set(0.7, 0.7, 1.8);
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(0.36 * s, 10, 8),
        new THREE.MeshBasicMaterial({
          color: colorInt,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      group.add(core, aura);
      this.scene.add(group);

      const vfx = this;
      let hitDone = false;
      return this._add({
        obj: group,
        age: 0,
        duration: 2.6,
        update(dt) {
          if (hitDone) return;
          const target = targetGetter();
          const toTarget = vfx._tmpDir.subVectors(target, group.position);
          const dist = toTarget.length();
          const step = (speed || 30) * dt;
          group.lookAt(target);
          if (dist <= step + 0.6 || this.age >= this.duration) {
            hitDone = true;
            this.age = this.duration;
            vfx.spawnParticleBurst(target, colorInt, Math.round(12 * Math.min(2, s)), 5.0 * Math.min(1.8, s), 0.42 * Math.min(2, s), 0.38);
            if (onHit) onHit();
            return;
          }
          toTarget.divideScalar(dist);
          group.position.addScaledVector(toTarget, step);
          core.rotation.z += dt * 10;
        },
      });
    }

    /**
     * LÔI DPS E: Tia sét chấn nhiếp đánh trúng kẻ địch làm giảm tốc đánh
     */
    spawnLightningZapE(startPos, targetPos) {
      const root = new THREE.Group();
      const sPos = new THREE.Vector3(startPos.x, 1.4, startPos.z);
      const ePos = new THREE.Vector3(targetPos.x, 1.3, targetPos.z);
      for (let i = 0; i < 4; i++) {
        const bolt = createLightningBoltLine(sPos, ePos, i % 2 === 0 ? 0xa574ff : 0x8ef2ff, 1.3, 8);
        root.add(bolt);
      }
      this.scene.add(root);
      this.spawnShockwave(targetPos, 0x9d6dff, 6.5, 0.45);
      this.spawnParticleBurst(ePos, 0x8ef2ff, 28, 9.5, 0.65, 0.48);
      return this._add({ obj: root, age: 0, duration: 0.34 });
    }

    /**
     * HỎA DPS E: Luồng Kiếm Khí Lửa hình bán nguyệt khổng lồ (to gấp 3 lần) lao thẳng khóa mục tiêu
     */
    spawnFireCrescentWave(startPos, targetGetter, onHit, scale) {
      const s = scale || 3.0;
      const group = new THREE.Group();
      group.position.copy(startPos);

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xff3b14,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xffe875,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const crescent = new THREE.Mesh(this._waveOuterGeo, outerMat);
      crescent.scale.setScalar(s);
      const coreArc = new THREE.Mesh(this._waveCoreGeo, innerMat);
      coreArc.scale.setScalar(s);
      coreArc.position.y = 0.04;
      group.add(crescent, coreArc);
      if (targetGetter) group.lookAt(targetGetter());
      this.scene.add(group);

      const vfx = this;
      let hitDone = false;
      let trailAccum = 0;
      return this._add({
        obj: group,
        age: 0,
        duration: 2.5,
        update(dt) {
          if (hitDone) return;
          const target = targetGetter();
          const dir = vfx._tmpDir.subVectors(target, group.position);
          const dist = dir.length();
          const step = 36 * dt;
          group.lookAt(target);
          trailAccum += dt;
          if (trailAccum >= 0.045) {
            trailAccum = 0;
            vfx.spawnParticleBurst(group.position, 0xff6b24, 5, 3.8, 0.55, 0.28);
          }
          if (dist <= step + 1.0 || this.age >= this.duration) {
            hitDone = true;
            this.age = this.duration;
            vfx.spawnParticleBurst(target, 0xff5a1f, 34, 11, 0.85, 0.55);
            vfx.spawnShockwave(target, 0xff6b24, 6.2, 0.42);
            if (onHit) onHit();
            return;
          }
          dir.divideScalar(dist);
          group.position.addScaledVector(dir, step);
        },
      });
    }

    /**
     * HỎA DPS Q — VIÊM NGỤC TAM LONG LÃNH ĐỊA:
     * Mặt đất sụp đổ thành biển nham thạch, kẻ địch bất động trên 1 tảng đá nổi duy nhất.
     * Người chơi bay từ từ lên không trung tỏa ánh vàng của lửa, triệu hồi 3 rồng lửa lượn vờn
     * quanh cơ thể rồi lần lượt tấn công kẻ địch nổ tung; kết thúc mặt đất trở lại bình thường!
     */
    spawnFireDragonsUltimate(casterGetter, targetGetter, callbacks) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      // Tảng đá nham thạch nổi duy nhất dưới chân kẻ địch giữa biển dung nham
      const initTarget = targetGetter();
      const rockGroup = new THREE.Group();
      rockGroup.position.set(initTarget.x, -0.35, initTarget.z);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x261712,
        emissive: 0x8c2408,
        emissiveIntensity: 0.45,
        roughness: 0.85,
        flatShading: true,
      });
      const rockTop = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 1.75, 1.4, 8), rockMat);
      rockTop.position.y = -0.35;
      const rockBottom = new THREE.Mesh(new THREE.ConeGeometry(1.72, 2.2, 7), rockMat);
      rockBottom.rotation.x = Math.PI;
      rockBottom.position.y = -2.1;
      const magmaRim = new THREE.Mesh(
        new THREE.TorusGeometry(2.35, 0.08, 6, 16),
        new THREE.MeshBasicMaterial({ color: 0xff9d2e })
      );
      magmaRim.rotation.x = Math.PI / 2;
      magmaRim.position.y = 0.25;
      rockGroup.add(rockTop, rockBottom, magmaRim);
      root.add(rockGroup);

      // 10 Chân Long Lửa đỏ-vàng rực rỡ lượn vờn quanh thân rồi tấn công liên hoàn!
      const dragonCount = 10;
      const dragons = [];
      for (let i = 0; i < dragonCount; i++) {
        const d = new EasternDragon({
          primaryColor: i % 2 === 0 ? 0xff3610 : 0xff5a14,
          bellyColor: 0xffdc5e,
          eyeColor: 0xfff9c4,
          hornColor: 0xffea96,
          scale: 0.64,
          segmentCount: 13,
          segSpacing: 0.40,
        });
        d.baseAngle = (i * Math.PI * 2) / dragonCount;
        d.tierOffset = (i % 3 - 1) * 1.15;
        d.diveStart = 1.85 + i * 0.22;
        d.diveEnd = d.diveStart + 0.46;
        d.impacted = false;
        d.coilEndPos = new THREE.Vector3();
        d.launchPos = new THREE.Vector3(0, 18, 0);
        d.launchReady = false;
        d.trailAccum = 0;
        root.add(d.root);
        dragons.push(d);
      }

      const headPos = new THREE.Vector3();
      const lookPos = new THREE.Vector3();
      const ctrlPos = new THREE.Vector3();
      const totalDur = 4.65;
      let goldSparkTimer = 0;

      return this._add({
        obj: root,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const casterPos = casterGetter();
          const targetPos = targetGetter();
          rockGroup.position.set(targetPos.x, -0.32 + Math.sin(t * 2.4) * 0.06, targetPos.z);

          // Người chơi bay từ từ lên không trung (y=0 -> 5.0m) rồi hạ xuống cuối chiêu
          let liftY = 0;
          if (t < 1.35) {
            const p = t / 1.35;
            liftY = (1 - Math.pow(1 - p, 2)) * 5.0;
          } else if (t < totalDur - 0.6) {
            liftY = 5.0 + Math.sin(t * 2.6) * 0.25;
          } else {
            const p = Math.min(1, (t - (totalDur - 0.6)) / 0.6);
            liftY = 5.0 * (1 - p);
          }
          if (callbacks && callbacks.onCasterLift) callbacks.onCasterLift(liftY);

          goldSparkTimer += dt;
          if (goldSparkTimer >= 0.09 && t < totalDur - 0.4) {
            goldSparkTimer = 0;
            vfx.spawnParticleBurst(
              new THREE.Vector3(casterPos.x, liftY + 1.1, casterPos.z),
              0xffd24d,
              6,
              4.5,
              0.55,
              0.42
            );
          }

          for (let i = 0; i < dragonCount; i++) {
            const d = dragons[i];
            if (d.impacted) {
              d.setVisible(false);
              continue;
            }

            if (t < 1.55) {
              // Giai đoạn 1: 10 Rồng Lửa lượn vờn xoắn ốc nhiều tầng quanh cơ thể người chơi
              const a = d.baseAngle + t * 4.6;
              const radius = 3.0 + (i % 2) * 1.15 + Math.sin(t * 3.5 + i) * 0.35;
              const y = liftY + 1.1 + d.tierOffset + Math.sin(t * 4.2 + i * 1.3) * 0.85;
              headPos.set(casterPos.x + Math.cos(a) * radius, y, casterPos.z + Math.sin(a) * radius);
              const nextA = a + 0.34;
              lookPos.set(
                casterPos.x + Math.cos(nextA) * radius,
                y + 0.28,
                casterPos.z + Math.sin(nextA) * radius
              );
              d.coilEndPos.copy(headPos);
              d.updatePose(headPos, lookPos, 1.0, t, 0.36);
            } else if (t < d.diveStart) {
              // Giai đoạn 2: Bay vút lên bầu trời đỏ rực hóa Cự Long Lửa
              const p = Math.min(1, (t - 1.55) / Math.max(0.15, d.diveStart - 1.55));
              const ease = 1 - Math.pow(1 - p, 2);
              const skyAngle = d.baseAngle + 2.8 + p * 1.0;
              const skyX = targetPos.x + Math.cos(skyAngle) * 10.5;
              const skyY = 16.5 + (i % 4) * 1.8;
              const skyZ = targetPos.z + Math.sin(skyAngle) * 10.5;
              headPos.set(
                d.coilEndPos.x + (skyX - d.coilEndPos.x) * ease,
                d.coilEndPos.y + (skyY - d.coilEndPos.y) * ease,
                d.coilEndPos.z + (skyZ - d.coilEndPos.z) * ease
              );
              lookPos.set(headPos.x - Math.sin(skyAngle) * 3, headPos.y + 4 * (1 - p), headPos.z + Math.cos(skyAngle) * 3);
              d.launchPos.copy(headPos);
              d.launchReady = true;
              d.updatePose(headPos, lookPos, 1.0 + ease * 0.95, t, 0.45);
            } else {
              // Giai đoạn 3: 10 Rồng Lửa lần lượt bổ nhào theo đường cong S-curve đánh vào kẻ địch!
              if (!d.launchReady) {
                const skyAngle = d.baseAngle + 3.8;
                d.launchPos.set(targetPos.x + Math.cos(skyAngle) * 10.5, 16.5 + (i % 4) * 1.8, targetPos.z + Math.sin(skyAngle) * 10.5);
                d.launchReady = true;
              }
              const p = Math.min(1, (t - d.diveStart) / (d.diveEnd - d.diveStart));
              const u = p * p;
              const inv = 1 - u;
              const sideAngle = d.baseAngle + 1.1;
              ctrlPos.set(
                (d.launchPos.x + targetPos.x) * 0.5 + Math.cos(sideAngle) * 4.8,
                (d.launchPos.y + targetPos.y) * 0.55,
                (d.launchPos.z + targetPos.z) * 0.5 + Math.sin(sideAngle) * 4.8
              );
              headPos.set(
                inv * inv * d.launchPos.x + 2 * inv * u * ctrlPos.x + u * u * targetPos.x,
                inv * inv * d.launchPos.y + 2 * inv * u * ctrlPos.y + u * u * targetPos.y,
                inv * inv * d.launchPos.z + 2 * inv * u * ctrlPos.z + u * u * targetPos.z
              );
              const uN = Math.min(1, u + 0.08);
              const invN = 1 - uN;
              lookPos.set(
                invN * invN * d.launchPos.x + 2 * invN * uN * ctrlPos.x + uN * uN * targetPos.x,
                invN * invN * d.launchPos.y + 2 * invN * uN * ctrlPos.y + uN * uN * targetPos.y,
                invN * invN * d.launchPos.z + 2 * invN * uN * ctrlPos.z + uN * uN * targetPos.z
              );
              d.updatePose(headPos, lookPos, 1.95, t, 0.56);

              if (p >= 1) {
                d.impacted = true;
                d.setVisible(false);
                vfx.spawnShockwave(targetPos, 0xff4214, 7.2, 0.48);
                vfx.spawnParticleBurst(targetPos, 0xff5a18, 24, 12, 0.8, 0.55);
                if (callbacks && callbacks.onDragonHit) callbacks.onDragonHit(i);
              }
            }
          }
          if (t >= totalDur - 0.05 && callbacks && callbacks.onCasterLift) {
            callbacks.onCasterLift(0);
          }
        },
      });
    }

    /**
     * LÔI DPS Q — THẬP THỦ THẦN LÔI LÃNH ĐỊA:
     * Bầu trời & mặt đất tối sầm. Triệu hồi 10 Bàn Tay Khổng Lồ điêu khắc rõ từng đốt ngón tay
     * (cổ tay, lòng bàn tay, ngón cái & 4 ngón tay có khớp đốt + móng sét) từ trên trời đâm xuống!
     */
    spawnLightningDragonUltimate(casterGetter, targetGetter, callbacks) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const palmMat = new THREE.MeshStandardMaterial({
        color: 0x5c34f0,
        emissive: 0x4520c9,
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.86,
        roughness: 0.28,
        metalness: 0.45,
      });
      const fingerMat = new THREE.MeshStandardMaterial({
        color: 0x7c54ff,
        emissive: 0x5a36e6,
        emissiveIntensity: 0.95,
        roughness: 0.22,
        metalness: 0.5,
      });
      const jointMat = new THREE.MeshStandardMaterial({
        color: 0x9cf7ff,
        emissive: 0x62e5ff,
        emissiveIntensity: 1.25,
        roughness: 0.15,
      });

      /**
       * Dựng 1 Bàn Tay Khổng Lồ sắc nét hướng mũi ngón tay xuống dưới (-Y) để đâm từ trên trời xuống!
       */
      function buildGiantArticulatedHand() {
        const hand = new THREE.Group();
        // Cổ tay & cẳng tay năng lượng
        const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.62, 2.2, 10), palmMat);
        wrist.position.y = 2.4;
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.12, 8, 16), jointMat);
        cuff.rotation.x = Math.PI / 2;
        cuff.position.y = 1.4;
        // Lòng bàn tay rộng & mu bàn tay nổi khối
        const palm = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.1, 0.62), palmMat);
        palm.position.y = 0.25;
        const palmBack = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.7, 0.78), palmMat);
        palmBack.position.y = 0.35;
        hand.add(wrist, cuff, palm, palmBack);

        // 4 Ngón tay rõ từng đốt (Trỏ, Giữa, Áp út, Út) hướng xuống -Y
        const fingerSpecs = [
          { x: -0.78, len: 1.95, r: 0.20, splay: 0.10 },
          { x: -0.26, len: 2.25, r: 0.21, splay: 0.03 },
          { x: 0.26, len: 2.12, r: 0.20, splay: -0.04 },
          { x: 0.78, len: 1.72, r: 0.17, splay: -0.12 },
        ];
        fingerSpecs.forEach((f) => {
          const fg = new THREE.Group();
          fg.position.set(f.x, -0.82, 0);
          fg.rotation.z = f.splay;

          // Khớp gốc ngón tay (knuckle)
          const knuckle = new THREE.Mesh(new THREE.SphereGeometry(f.r * 1.15, 8, 8), jointMat);
          // Đốt 1 (proximal phalanx)
          const seg1Len = f.len * 0.48;
          const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(f.r * 0.92, f.r, seg1Len, 8), fingerMat);
          seg1.position.y = -seg1Len * 0.5;
          // Khớp giữa ngón tay
          const midJoint = new THREE.Mesh(new THREE.SphereGeometry(f.r * 0.98, 8, 8), jointMat);
          midJoint.position.y = -seg1Len;
          // Đốt 2 + Đầu ngón tay thuôn nhọn (distal phalanx — hơi khum về phía trước tạo dáng đâm/chụp uy lực)
          const seg2Len = f.len * 0.52;
          const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(f.r * 0.55, f.r * 0.88, seg2Len, 8), fingerMat);
          seg2.position.set(0, -seg1Len - seg2Len * 0.48, 0.14);
          seg2.rotation.x = -0.22;
          // Đầu móng phát quang sét sắc nhọn
          const nail = new THREE.Mesh(new THREE.ConeGeometry(f.r * 0.55, 0.48, 6), jointMat);
          nail.rotation.x = Math.PI - 0.22;
          nail.position.set(0, -seg1Len - seg2Len - 0.16, 0.24);

          fg.add(knuckle, seg1, midJoint, seg2, nail);
          hand.add(fg);
        });

        // Ngón cái (Thumb) tách rõ bên hông bàn tay với 2 đốt khớp
        const thumb = new THREE.Group();
        thumb.position.set(-1.12, -0.05, 0.22);
        thumb.rotation.z = 0.58;
        thumb.rotation.x = -0.28;
        const tJoint1 = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), jointMat);
        const tSeg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.85, 8), fingerMat);
        tSeg1.position.y = -0.42;
        const tJoint2 = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 8), jointMat);
        tJoint2.position.y = -0.85;
        const tSeg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 0.82, 8), fingerMat);
        tSeg2.position.set(0.12, -1.24, 0.10);
        tSeg2.rotation.z = -0.26;
        const tNail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 6), jointMat);
        tNail.rotation.x = Math.PI;
        tNail.position.set(0.22, -1.72, 0.14);
        thumb.add(tJoint1, tSeg1, tJoint2, tSeg2, tNail);
        hand.add(thumb);

        return hand;
      }

      const handCount = 10;
      const hands = [];
      const initTgt = targetGetter();
      for (let i = 0; i < handCount; i++) {
        const h = buildGiantArticulatedHand();
        const a = (i / handCount) * Math.PI * 2;
        const spreadR = i === handCount - 1 ? 0 : 2.6 + (i % 3) * 1.4;
        const startX = initTgt.x + Math.cos(a) * (spreadR + 3.2);
        const startZ = initTgt.z + Math.sin(a) * (spreadR + 3.2);
        const targetX = initTgt.x + Math.cos(a) * (spreadR * 0.42);
        const targetZ = initTgt.z + Math.sin(a) * (spreadR * 0.42);
        h.position.set(startX, 24, startZ);
        h.rotation.y = -a + Math.PI * 0.5;
        h.scale.setScalar(i === handCount - 1 ? 1.55 : 1.05);
        root.add(h);
        hands.push({
          group: h,
          startPos: new THREE.Vector3(startX, 24, startZ),
          endPos: new THREE.Vector3(targetX, 2.2, targetZ),
          dropStart: 0.45 + i * 0.26,
          dropDur: 0.42,
          impacted: false,
        });
      }

      let floorBolts = [];
      let boltTimer = 0;
      const totalDur = 4.25;

      function clearBolts() {
        for (let i = 0; i < floorBolts.length; i++) vfx._disposeObject(floorBolts[i]);
        floorBolts.length = 0;
      }

      return this._add({
        obj: root,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const target = targetGetter();

          for (let i = 0; i < handCount; i++) {
            const h = hands[i];
            if (t < h.dropStart) {
              // Treo trên bầu trời tối sầm rung nhẹ tích tụ lôi điện
              h.group.position.set(
                h.startPos.x,
                18 + Math.sin(t * 6 + i) * 0.5,
                h.startPos.z
              );
            } else if (!h.impacted) {
              const p = Math.min(1, (t - h.dropStart) / h.dropDur);
              const ease = p * p * p;
              h.group.position.lerpVectors(
                vfx._tmpVec.set(h.startPos.x, 18, h.startPos.z),
                h.endPos,
                ease
              );
              if (p >= 1) {
                h.impacted = true;
                vfx.spawnShockwave(h.endPos, 0x8f6bff, i === handCount - 1 ? 13.5 : 6.2, 0.52);
                vfx.spawnParticleBurst(
                  new THREE.Vector3(h.endPos.x, 1.4, h.endPos.z),
                  i % 2 === 0 ? 0x9b75ff : 0x8ef2ff,
                  i === handCount - 1 ? 52 : 22,
                  12,
                  0.78,
                  0.58
                );
                if (callbacks && callbacks.onHandImpact) callbacks.onHandImpact(i);
              }
            } else {
              // Sau khi đâm xuống thì tan mờ dần ở cuối chiêu
              if (t > totalDur - 0.65) {
                const fade = Math.max(0, (totalDur - t) / 0.65);
                h.group.scale.setScalar((i === handCount - 1 ? 1.55 : 1.05) * fade);
              }
            }
          }

          // Tia sét giật xung quanh mặt sân tối sầm
          boltTimer += dt;
          if (boltTimer >= 0.095 && t < totalDur - 0.15) {
            boltTimer = 0;
            clearBolts();
            for (let b = 0; b < 10; b++) {
              const a1 = Math.random() * Math.PI * 2;
              const r1 = 2 + Math.random() * 12;
              const bolt = createLightningBoltLine(
                new THREE.Vector3(target.x + Math.cos(a1) * r1, 16, target.z + Math.sin(a1) * r1),
                new THREE.Vector3(target.x + (Math.random() - 0.5) * 6, 0.3, target.z + (Math.random() - 0.5) * 6),
                b % 2 === 0 ? 0x8ef2ff : 0xa574ff,
                1.35,
                7
              );
              root.add(bolt);
              floorBolts.push(bolt);
            }
          }
          if (t >= totalDur - 0.1) clearBolts();
        },
      });
    }

    /**
     * THỦY DPS E: 3 Nhát chém sóng nước khổng lồ (3x) khóa mục tiêu liên hoàn
     */
    spawnWaterWavesE(casterGetter, targetGetter, onWaveHit, scale) {
      const vfx = this;
      const s = scale || 3.0;
      for (let i = 0; i < 3; i++) {
        const delay = i * 0.16;
        const dummy = new THREE.Group();
        this.scene.add(dummy);
        let launched = false;
        this._add({
          obj: dummy,
          age: 0,
          duration: delay + 0.05,
          update() {
            if (!launched && this.age >= delay) {
              launched = true;
              const start = casterGetter().clone().add(new THREE.Vector3(0, 1.3, 0));
              const waveGroup = new THREE.Group();
              waveGroup.position.copy(start);
              const outerMat = new THREE.MeshBasicMaterial({
                color: i === 2 ? 0x3be8ff : 0x1578ff,
                transparent: true,
                opacity: 0.9,
                side: THREE.DoubleSide,
                blending: THREE.NormalBlending,
                depthWrite: false,
              });
              const coreMat = new THREE.MeshBasicMaterial({
                color: 0xc2f8ff,
                transparent: true,
                opacity: 0.95,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              });
              const outerArc = new THREE.Mesh(vfx._waveOuterGeo, outerMat);
              outerArc.scale.setScalar(s);
              const coreArc = new THREE.Mesh(vfx._waveCoreGeo, coreMat);
              coreArc.scale.setScalar(s);
              coreArc.position.y = 0.03;
              waveGroup.add(outerArc, coreArc);
              if (targetGetter) waveGroup.lookAt(targetGetter());
              vfx.scene.add(waveGroup);

              let hit = false;
              vfx._add({
                obj: waveGroup,
                age: 0,
                duration: 2.4,
                update(dt) {
                  if (hit) return;
                  const tgt = targetGetter();
                  const dir = vfx._tmpDir.subVectors(tgt, waveGroup.position);
                  const dist = dir.length();
                  waveGroup.lookAt(tgt);
                  const step = 35 * dt;
                  if (dist <= step + 0.95 || this.age >= this.duration) {
                    hit = true;
                    this.age = this.duration;
                    vfx.spawnParticleBurst(tgt, 0x45d6ff, 26, 9.5, 0.72, 0.5);
                    vfx.spawnShockwave(tgt, 0x249bff, 5.5, 0.42);
                    if (onWaveHit) onWaveHit(i);
                    return;
                  }
                  dir.divideScalar(dist);
                  waveGroup.position.addScaledVector(dir, step);
                },
              });
            }
          },
        });
      }
    }

    /**
     * THỦY DPS Q — THẤT SẮC THỦY LONG QUYỂN:
     * Nước từ trên trời đổ xuống tạo vòi rồng xoáy khổng lồ tại vị trí kẻ địch,
     * có Rồng, Rắn và Cá Mập phát sáng 7 sắc cầu vồng bơi quanh vòng xoáy tấn công liên hoàn!
     */
    spawnWaterTsunamiQ(targetGetter, duration, onTick) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const totalDur = duration || 4.0;
      const initTgt = targetGetter();
      root.position.set(initTgt.x, 0, initTgt.z);

      // 1. Thác nước từ trên trời đổ thẳng xuống + Cột vòi rồng xoáy (Waterspout)
      const cascadeMat = new THREE.MeshBasicMaterial({
        color: 0x38b6ff,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const skyWaterfall = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 1.8, 26, 20, 1, true), cascadeMat);
      skyWaterfall.position.y = 13;
      root.add(skyWaterfall);

      const vortexMat = new THREE.MeshBasicMaterial({
        color: 0x1688ff,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const vortex = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 1.8, 12.5, 24, 1, true), vortexMat);
      vortex.position.y = 6.2;
      root.add(vortex);

      // Các vòng xoáy bọt nước cầu vồng quanh vòi rồng
      const RAINBOW_7 = [0xff2a2a, 0xff8c1a, 0xffe629, 0x2be65c, 0x1aa8ff, 0x5252ff, 0xc23bff];
      const vortexRings = [];
      for (let i = 0; i < 5; i++) {
        const rm = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xa6f6ff : RAINBOW_7[i % 7],
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2 + i * 0.78, 0.09, 6, 26), rm);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 1.2 + i * 2.3;
        root.add(ring);
        vortexRings.push({ ring, mat: rm });
      }

      // Hạt nước đổ từ trên trời xuống mặt sân
      const dropCount = 160;
      const dropArr = new Float32Array(dropCount * 3);
      for (let i = 0; i < dropCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 4.2;
        dropArr[i * 3] = Math.cos(a) * r;
        dropArr[i * 3 + 1] = Math.random() * 24;
        dropArr[i * 3 + 2] = Math.sin(a) * r;
      }
      const dropGeo = new THREE.BufferGeometry();
      dropGeo.setAttribute('position', new THREE.BufferAttribute(dropArr, 3));
      const dropMat = new THREE.PointsMaterial({
        map: this._glowTex,
        color: 0x99f2ff,
        size: 0.65,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const rainDrops = new THREE.Points(dropGeo, dropMat);
      root.add(rainDrops);

      // 2. Cá Mập 7 Sắc Cầu Vồng (Rainbow Giant Shark) bơi quanh vòng xoáy!
      const rainbowMats = RAINBOW_7.map((c) => new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 0.92,
        roughness: 0.2,
        metalness: 0.25,
      }));
      const shark = new THREE.Group();
      for (let s = 0; s < 7; s++) {
        const ratio = 1 - Math.abs(s - 2.2) / 5.2;
        const rad = Math.max(0.28, 0.95 * ratio);
        const slice = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), rainbowMats[s]);
        slice.scale.set(0.95, 0.85, 1.3);
        slice.position.z = 2.0 - s * 0.72;
        shark.add(slice);
      }
      const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.9, 4), rainbowMats[0]);
      dorsalFin.position.set(0, 1.15, 0.35);
      dorsalFin.rotation.x = -0.38;
      const pecL = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.85, 4), rainbowMats[2]);
      pecL.position.set(-1.15, -0.22, 0.6);
      pecL.rotation.z = 1.15;
      const pecR = pecL.clone();
      pecR.position.x = 1.15;
      pecR.rotation.z = -1.15;
      const tailTop = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.75, 4), rainbowMats[6]);
      tailTop.position.set(0, 0.52, -2.75);
      tailTop.rotation.x = -0.65;
      const tailBot = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.25, 4), rainbowMats[5]);
      tailBot.position.set(0, -0.35, -2.65);
      tailBot.rotation.x = Math.PI + 0.55;
      shark.add(dorsalFin, pecL, pecR, tailTop, tailBot);
      root.add(shark);

      // 3. Rắn Biển 7 Sắc Cầu Vồng (Rainbow Sea Serpent)
      const serpent = new EasternDragon({
        primaryColor: 0x2be65c,
        bellyColor: 0xfff59d,
        eyeColor: 0xffffff,
        hornColor: 0xff8c1a,
        rainbow: true,
        scale: 0.72,
        segmentCount: 16,
        segSpacing: 0.42,
      });

      // 4. Rồng Nước 7 Sắc Cầu Vồng (Rainbow Water Dragon)
      const waterDragon = new EasternDragon({
        primaryColor: 0x1aa8ff,
        bellyColor: 0xffffff,
        eyeColor: 0xffffff,
        hornColor: 0xffe629,
        rainbow: true,
        scale: 1.02,
        segmentCount: 20,
        segSpacing: 0.44,
      });

      const extraCleanup = new THREE.Group();
      extraCleanup.add(serpent.root, waterDragon.root);
      this.scene.add(extraCleanup);

      const headPos = new THREE.Vector3();
      const lookPos = new THREE.Vector3();
      let tickTimer = 0.25;

      return this._add({
        obj: root,
        extraObj: extraCleanup,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const tgt = targetGetter();
          root.position.set(tgt.x, 0, tgt.z);

          skyWaterfall.rotation.y += dt * 3.8;
          vortex.rotation.y += dt * 5.6;
          for (let i = 0; i < vortexRings.length; i++) {
            vortexRings[i].ring.rotation.z += dt * (4.5 + i * 1.3);
          }

          // Nước từ trời đổ xuống ào ạt
          const arr = dropGeo.attributes.position.array;
          for (let i = 0; i < dropCount; i++) {
            arr[i * 3 + 1] -= dt * (18 + (i % 5) * 3.5);
            if (arr[i * 3 + 1] < 0.2) arr[i * 3 + 1] = 22 + Math.random() * 4;
          }
          dropGeo.attributes.position.needsUpdate = true;

          // Cá Mập 7 sắc bơi quay vòng xoáy
          const sA = t * 4.2;
          const sR = 4.6;
          const sY = 3.2 + Math.sin(t * 4.5) * 1.1;
          shark.position.set(Math.cos(sA) * sR, sY, Math.sin(sA) * sR);
          shark.lookAt(tgt.x + Math.cos(sA + 0.4) * sR, sY, tgt.z + Math.sin(sA + 0.4) * sR);

          // Rắn 7 sắc uốn lượn tầng thấp quanh vòng xoáy
          const rA = t * 5.2 + 2.1;
          const rR = 3.8;
          const rY = 1.8 + Math.sin(t * 5.8) * 0.85;
          headPos.set(tgt.x + Math.cos(rA) * rR, rY, tgt.z + Math.sin(rA) * rR);
          lookPos.set(tgt.x + Math.cos(rA + 0.42) * rR, rY + 0.2, tgt.z + Math.sin(rA + 0.42) * rR);
          serpent.updatePose(headPos, lookPos, 1.0, t, 0.45);

          // Rồng 7 sắc uốn xoáy tầng cao quanh vòi rồng
          const wA = -t * 4.5 + 4.2;
          const wR = 4.8;
          const wY = 6.2 + Math.sin(t * 3.8) * 2.0;
          headPos.set(tgt.x + Math.cos(wA) * wR, wY, tgt.z + Math.sin(wA) * wR);
          lookPos.set(tgt.x + Math.cos(wA - 0.42) * wR, wY + 0.35, tgt.z + Math.sin(wA - 0.42) * wR);
          waterDragon.updatePose(headPos, lookPos, 1.0, t, 0.48);

          tickTimer += dt;
          if (tickTimer >= 0.62) {
            tickTimer -= 0.62;
            vfx.spawnParticleBurst(new THREE.Vector3(tgt.x, 2.0, tgt.z), 0x52e5ff, 26, 9.5, 0.68, 0.48);
            vfx.spawnShockwave(tgt, 0x2490ff, 6.5, 0.42);
            if (onTick) onTick();
          }

          if (t > totalDur - 0.6) {
            const fade = Math.max(0, (totalDur - t) / 0.6);
            cascadeMat.opacity = fade * 0.34;
            vortexMat.opacity = fade * 0.28;
            dropMat.opacity = fade * 0.88;
            for (let i = 0; i < vortexRings.length; i++) vortexRings[i].mat.opacity = fade * 0.55;
          }
        },
      });
    }

    /**
     * MỘC DPS E: Dây leo gai khổng lồ (3x) trồi lên từ mặt đất trói chân địch
     */
    spawnWoodVinesE(targetPos, duration, scale) {
      const s = scale || 2.6;
      const root = new THREE.Group();
      root.position.set(targetPos.x, 0, targetPos.z);

      const vineMat = new THREE.MeshStandardMaterial({
        color: 0x2bbf66,
        emissive: 0x166e3a,
        emissiveIntensity: 0.72,
        roughness: 0.55,
      });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.24 * s * 0.5, 2.6 * s * 0.65, 6), vineMat);
        thorn.position.set(Math.cos(a) * 1.35, 1.35, Math.sin(a) * 1.35);
        thorn.rotation.z = Math.cos(a) * 0.36;
        thorn.rotation.x = -Math.sin(a) * 0.36;
        root.add(thorn);
      }
      this.scene.add(root);
      this.spawnShockwave(targetPos, 0x55f08e, 6.2, 0.48);
      this.spawnParticleBurst(new THREE.Vector3(targetPos.x, 1.2, targetPos.z), 0x6bffa3, 30, 8.0, 0.65, 0.58);

      return this._add({
        obj: root,
        age: 0,
        duration: duration || 1.5,
        update() {
          const p = Math.min(1, this.age / 0.2);
          root.scale.set(1, p, 1);
        },
      });
    }

    /**
     * Lá kiếm xanh ngọc khóa mục tiêu (cho Mộc DPS Q)
     */
    spawnWoodLeafBlade(startPos, targetGetter, speed, onHit) {
      const group = new THREE.Group();
      group.position.copy(startPos);

      const bladeHolder = new THREE.Group();
      const leafMat = new THREE.MeshStandardMaterial({
        color: 0x3bf08a,
        emissive: 0x1dd46e,
        emissiveIntensity: 1.25,
        roughness: 0.24,
        metalness: 0.2,
        side: THREE.DoubleSide,
      });
      const leafMesh = new THREE.Mesh(this._leafBladeGeo, leafMat);

      const auraMat = new THREE.MeshBasicMaterial({
        color: 0x80ffbc,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const auraMesh = new THREE.Mesh(this._leafBladeGeo, auraMat);
      auraMesh.scale.set(1.26, 1, 1.14);

      const spineMat = new THREE.MeshBasicMaterial({ color: 0xeafff2 });
      const spineMesh = new THREE.Mesh(this._leafSpineGeo, spineMat);

      bladeHolder.add(leafMesh, auraMesh, spineMesh);
      bladeHolder.rotation.z = Math.random() * Math.PI;
      group.add(bladeHolder);
      if (targetGetter) group.lookAt(targetGetter());
      this.scene.add(group);

      const vfx = this;
      let hitDone = false;
      return this._add({
        obj: group,
        age: 0,
        duration: 2.6,
        update(dt) {
          if (hitDone) return;
          const target = targetGetter();
          const toTarget = vfx._tmpDir.subVectors(target, group.position);
          const dist = toTarget.length();
          const step = (speed || 34) * dt;
          group.lookAt(target);
          bladeHolder.rotation.z += dt * 7.5;
          if (dist <= step + 0.65 || this.age >= this.duration) {
            hitDone = true;
            this.age = this.duration;
            vfx.spawnParticleBurst(target, 0x63f29a, 14, 5.6, 0.44, 0.36);
            if (onHit) onHit();
            return;
          }
          toTarget.divideScalar(dist);
          group.position.addScaledVector(toTarget, step);
        },
      });
    }

    /**
     * MỘC DPS Q — THÁI CỔ LINH THỤ & TỨ NHÃN HƯ KHÔNG LÃNH ĐỊA:
     * Triệu hồi Đại Cổ Thụ khổng lồ, người chơi bay từ từ tới trước tán cây -> xé toạc vùng không gian
     * trước mặt -> triệu hồi 4 con mắt khổng lồ trên bầu trời nhìn xuống kẻ địch -> bắn dây leo trói chặt
     * rồi kích nổ tung!
     */
    spawnWoodTreeQ(casterGetter, targetGetter, duration, callbacks) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const totalDur = duration || 4.5;
      const initCast = casterGetter();
      const initTgt = targetGetter();
      const dx0 = initTgt.x - initCast.x;
      const dz0 = initTgt.z - initCast.z;
      const len0 = Math.max(0.01, Math.hypot(dx0, dz0));
      const fwdX = dx0 / len0;
      const fwdZ = dz0 / len0;

      // 1. Đại Cổ Thụ Khổng Lồ (cao 18m) đặt NGAY GIỮA SÂN (0, 0, 0) trong không gian màu xanh!
      const treeGroup = new THREE.Group();
      treeGroup.position.set(0, 0, 0);
      const greenDomainMat = new THREE.MeshBasicMaterial({
        color: 0x1ee678,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        depthWrite: false,
      });
      const greenDome = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), greenDomainMat);
      root.add(greenDome);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3f2b19, roughness: 0.86 });
      const canopyMat = new THREE.MeshStandardMaterial({
        color: 0x3ef289,
        emissive: 0x1ca858,
        emissiveIntensity: 0.78,
        transparent: true,
        opacity: 0.9,
        flatShading: true,
      });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.4, 12.5, 10), trunkMat);
      trunk.position.y = 6.2;
      treeGroup.add(trunk);
      for (let b = 0; b < 5; b++) {
        const a = (b * Math.PI * 2) / 5;
        const bough = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.72, 6.2, 7), trunkMat);
        bough.position.set(Math.cos(a) * 2.4, 10.6, Math.sin(a) * 2.4);
        bough.rotation.z = -Math.cos(a) * 0.75;
        bough.rotation.x = Math.sin(a) * 0.75;
        treeGroup.add(bough);
        const leafCluster = new THREE.Mesh(new THREE.DodecahedronGeometry(3.8, 1), canopyMat);
        leafCluster.position.set(Math.cos(a) * 4.4, 12.4 + (b % 2) * 1.4, Math.sin(a) * 4.4);
        treeGroup.add(leafCluster);
      }
      const crownCanopy = new THREE.Mesh(new THREE.DodecahedronGeometry(5.2, 1), canopyMat);
      crownCanopy.position.y = 14.5;
      treeGroup.add(crownCanopy);
      root.add(treeGroup);

      // 2. Vết Xé Toạc Không Gian trước mặt người chơi
      const riftGroup = new THREE.Group();
      riftGroup.position.set(initCast.x + fwdX * 2.8, 4.4, initCast.z + fwdZ * 2.8);
      riftGroup.lookAt(initTgt.x, 4.4, initTgt.z);
      const riftShape = new THREE.Shape();
      riftShape.moveTo(0, 3.2);
      riftShape.lineTo(0.85, 1.1);
      riftShape.lineTo(0.35, 0.2);
      riftShape.lineTo(0.95, -0.8);
      riftShape.lineTo(0, -3.2);
      riftShape.lineTo(-0.9, -0.9);
      riftShape.lineTo(-0.35, 0.1);
      riftShape.lineTo(-0.85, 1.2);
      riftShape.closePath();
      const riftCore = new THREE.Mesh(
        new THREE.ShapeGeometry(riftShape),
        new THREE.MeshBasicMaterial({ color: 0x05020a, side: THREE.DoubleSide })
      );
      const riftEdge = new THREE.Mesh(
        new THREE.ShapeGeometry(riftShape),
        new THREE.MeshBasicMaterial({
          color: 0x58ff9e,
          transparent: true,
          opacity: 0.75,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        })
      );
      riftEdge.scale.set(1.32, 1.14, 1);
      riftEdge.position.z = -0.04;
      riftGroup.add(riftCore, riftEdge);
      riftGroup.scale.set(0.01, 0.01, 1);
      riftGroup.visible = false;
      root.add(riftGroup);

      // 3. 4 Con Mắt Khổng Lồ trên bầu trời nhìn xuống kẻ địch!
      const skyEyes = [];
      const eyeScleraMat = new THREE.MeshBasicMaterial({ color: 0x0b1a14, side: THREE.DoubleSide });
      const eyeIrisMat = new THREE.MeshBasicMaterial({ color: 0x52ff96 });
      const eyePupilMat = new THREE.MeshBasicMaterial({ color: 0x050908 });
      const eyeRimMat = new THREE.MeshBasicMaterial({ color: 0xb8ffd6, side: THREE.DoubleSide });

      const eyeShape = new THREE.Shape();
      eyeShape.moveTo(-2.6, 0);
      eyeShape.quadraticCurveTo(0, 1.65, 2.6, 0);
      eyeShape.quadraticCurveTo(0, -1.65, -2.6, 0);
      const eyeGeo = new THREE.ShapeGeometry(eyeShape, 16);

      const eyeOffsets = [
        [-7.2, 13.5, -2.5],
        [-2.5, 15.2, -3.5],
        [2.5, 15.2, -3.5],
        [7.2, 13.5, -2.5],
      ];
      for (let i = 0; i < 4; i++) {
        const eg = new THREE.Group();
        const sclera = new THREE.Mesh(eyeGeo, eyeScleraMat);
        const rim = new THREE.Mesh(eyeGeo, eyeRimMat);
        rim.scale.set(1.08, 1.15, 1);
        rim.position.z = -0.05;
        const irisGroup = new THREE.Group();
        const iris = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20), eyeIrisMat);
        iris.position.z = 0.06;
        const pupil = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 1.45), eyePupilMat);
        pupil.position.z = 0.12;
        irisGroup.add(iris, pupil);
        eg.add(sclera, rim, irisGroup);
        const basePos = new THREE.Vector3(
          initTgt.x + eyeOffsets[i][0],
          eyeOffsets[i][1],
          initTgt.z + eyeOffsets[i][2]
        );
        eg.position.copy(basePos);
        eg.userData.basePos = basePos;
        eg.userData.irisGroup = irisGroup;
        eg.scale.set(1, 0.01, 1);
        eg.visible = false;
        root.add(eg);
        skyEyes.push(eg);
      }

      // 4. Dây leo bắn từ 4 con mắt xuống trói chặt kẻ địch rồi nổ tung
      let vinesSpawned = false;
      let exploded = false;
      const vineGroup = new THREE.Group();
      root.add(vineGroup);

      return this._add({
        obj: root,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const tgt = targetGetter();

          // Cổ thụ mọc lên mạnh mẽ
          const treeGrow = Math.min(1, t / 0.65);
          const endFade = t > totalDur - 0.6 ? Math.max(0, (totalDur - t) / 0.6) : 1;
          treeGroup.scale.setScalar(treeGrow * endFade);
          crownCanopy.rotation.y += dt * 0.4;

          // Người chơi bay từ từ lên phía trước Đại Cổ Thụ
          let liftY = 0;
          if (t < 1.1) {
            liftY = (t / 1.1) * 4.0;
          } else if (t < totalDur - 0.6) {
            liftY = 4.0 + Math.sin(t * 2.5) * 0.2;
          } else {
            liftY = 4.0 * Math.max(0, (totalDur - t) / 0.6);
          }
          if (callbacks && callbacks.onCasterLift) callbacks.onCasterLift(liftY);

          // Pha 2 (0.85 -> 2.3s): Xé toạc không gian & 4 Con Mắt Khổng Lồ mở ra DI CHUYỂN ĐỘNG ĐẬY QUÉT NHÌN trước khi tấn công!
          if (t >= 0.8) {
            riftGroup.visible = true;
            const rp = Math.min(1, (t - 0.8) / 0.42);
            riftGroup.scale.set(rp * endFade, rp * endFade, 1);
          }
          if (t >= 1.05) {
            const ep = Math.min(1, (t - 1.05) / 0.42);
            for (let i = 0; i < 4; i++) {
              const eg = skyEyes[i];
              eg.visible = true;
              eg.scale.set(endFade, Math.max(0.02, ep * endFade), 1);
              const bp = eg.userData.basePos;
              const ig = eg.userData.irisGroup;
              if (t < 2.3) {
                // Động đậy lơ lửng & liếc tròng mắt trái-phải-xuống đầy sống động trước khi khóa mục tiêu!
                eg.position.set(
                  bp.x + Math.sin(t * 4.5 + i * 1.6) * 0.95,
                  bp.y + Math.cos(t * 3.8 + i * 1.2) * 0.72,
                  bp.z
                );
                ig.position.set(
                  Math.sin(t * 7.2 + i * 2.1) * 0.65,
                  Math.cos(t * 5.6 + i) * 0.32,
                  0
                );
              } else {
                // Khóa cứng tròng mắt nhìn chằm chằm vào kẻ địch để bắn dây leo!
                eg.position.lerp(bp, Math.min(1, dt * 8));
                ig.position.lerp(vfx._tmpVec.set(0, 0, 0), Math.min(1, dt * 12));
              }
              eg.lookAt(tgt.x, 1.2, tgt.z);
            }
          }

          // Pha 3 (2.3s): Bắn dây leo từ 4 con mắt xuống quấn trói kẻ địch
          if (t >= 2.3 && !vinesSpawned) {
            vinesSpawned = true;
            const vineMat = new THREE.MeshStandardMaterial({
              color: 0x32eb7e,
              emissive: 0x1ba352,
              emissiveIntensity: 0.9,
              roughness: 0.4,
            });
            for (let i = 0; i < 4; i++) {
              const startP = skyEyes[i].position.clone();
              const midP = startP.clone().lerp(new THREE.Vector3(tgt.x, 1.2, tgt.z), 0.5);
              midP.x += (i % 2 === 0 ? -1.8 : 1.8);
              const curve = new THREE.CatmullRomCurve3([startP, midP, new THREE.Vector3(tgt.x, 1.2, tgt.z)]);
              const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.22, 6, false), vineMat);
              vineGroup.add(tube);
            }
            // Vòng dây leo quấn quanh thân kẻ địch
            for (let c = 0; c < 4; c++) {
              const coil = new THREE.Mesh(new THREE.TorusGeometry(1.15 - c * 0.08, 0.14, 6, 18), vineMat);
              coil.rotation.x = Math.PI / 2 + (c - 1.5) * 0.22;
              coil.position.set(tgt.x, 0.45 + c * 0.45, tgt.z);
              vineGroup.add(coil);
            }
            if (callbacks && callbacks.onBind) callbacks.onBind();
          }

          // Pha 4 (3.35s): Dây leo & 4 con mắt kích nổ tung kẻ địch!
          if (t >= 3.35 && !exploded) {
            exploded = true;
            vineGroup.visible = false;
            vfx.spawnShockwave(tgt, 0x58ff9e, 13.5, 0.65);
            vfx.spawnShockwave(tgt, 0xe8fff0, 8.5, 0.48);
            vfx.spawnParticleBurst(new THREE.Vector3(tgt.x, 1.6, tgt.z), 0x58ff9e, 60, 15, 0.9, 0.8);
            vfx.spawnParticleBurst(new THREE.Vector3(tgt.x, 1.6, tgt.z), 0xffffff, 30, 11, 0.7, 0.6);
            if (callbacks && callbacks.onExplode) callbacks.onExplode();
          }

          if (t >= totalDur - 0.05 && callbacks && callbacks.onCasterLift) {
            callbacks.onCasterLift(0);
          }
        },
      });
    }

    /**
     * BĂNG DPS E: 5 Mảnh Băng Tinh khổng lồ (3x) khóa mục tiêu
     */
    spawnIceShardsE(casterPos, targetGetter, onShardHit, scale) {
      const vfx = this;
      const s = scale || 2.8;
      for (let i = 0; i < 5; i++) {
        const offsetAngle = (i - 2) * 0.48;
        const start = new THREE.Vector3(
          casterPos.x + Math.cos(offsetAngle) * 2.2,
          2.0 + Math.abs(i - 2) * 0.32,
          casterPos.z + Math.sin(offsetAngle) * 2.2
        );
        const shard = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.25 * s, 0),
          new THREE.MeshStandardMaterial({
            color: 0xc2f5ff,
            emissive: 0x55ccff,
            emissiveIntensity: 1.2,
            roughness: 0.1,
          })
        );
        shard.scale.set(0.55, 0.55, 2.4);
        shard.position.copy(start);
        this.scene.add(shard);

        const delay = i * 0.065;
        let hit = false;
        this._add({
          obj: shard,
          age: 0,
          duration: 2.6,
          update(dt) {
            if (hit) return;
            const tgt = targetGetter();
            shard.lookAt(tgt);
            if (this.age < delay) return;
            const dir = vfx._tmpDir.subVectors(tgt, shard.position);
            const dist = dir.length();
            const step = 36 * dt;
            if (dist <= step + 0.9 || this.age >= this.duration) {
              hit = true;
              this.age = this.duration;
              vfx.spawnParticleBurst(tgt, 0xa8ecff, 18, 8.5, 0.62, 0.42);
              if (onShardHit) onShardHit(i);
              return;
            }
            dir.divideScalar(dist);
            shard.position.addScaledVector(dir, step);
          },
        });
      }
    }

    /**
     * BĂNG DPS Q — TỨ LONG BĂNG KIẾM BÃO TUYẾT LÃNH ĐỊA:
     * Cơ thể tỏa ánh sáng trắng -> 4 đại kiếm đầu rồng trắng phóng từ trời xuống chặn 4 hướng quanh địch ->
     * xoay tốc độ cao tạo cơn lốc bão tuyết vòng đầu rồng cuốn kẻ địch bay lên giữa không trung ->
     * 4 thanh kiếm trở về dạng kiếm thường rồi đồng loạt đâm xuyên tới kẻ địch!
     */
    spawnIcePillarQ(targetGetter, callbacks) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const totalDur = 4.65;
      const initTgt = targetGetter();
      root.position.set(initTgt.x, 0, initTgt.z);

      const iceBladeMat = new THREE.MeshStandardMaterial({
        color: 0xe6faff,
        emissive: 0x70d6ff,
        emissiveIntensity: 0.85,
        roughness: 0.1,
        metalness: 0.25,
      });
      const whiteDragonMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xc2f2ff,
        emissiveIntensity: 0.9,
        roughness: 0.15,
      });

      // Xây dựng 4 Thanh Đại Kiếm Băng (cao 8.5m) có Đầu Rồng Trắng hướng xuống ở phần mũi!
      const swordOrbitGroup = new THREE.Group();
      root.add(swordOrbitGroup);
      const swords = [];

      function buildDragonIceSword() {
        const sg = new THREE.Group();
        // Lưỡi đại kiếm pha lê (mũi hướng -Y để cắm từ trời xuống!)
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 6.8, 0.22), iceBladeMat);
        blade.position.y = 0;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.8, 4), iceBladeMat);
        tip.rotation.x = Math.PI;
        tip.rotation.y = Math.PI / 4;
        tip.position.y = -4.3;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.36, 0.5), whiteDragonMat);
        guard.position.y = 3.5;
        const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 1.5, 8), whiteDragonMat);
        hilt.position.y = 4.4;
        sg.add(blade, tip, guard, hilt);

        // Đầu Rồng Trắng điêu khắc gắn hướng mũi xuống dưới (-Y)
        const dHead = new THREE.Group();
        dHead.position.y = -2.4;
        const snout = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.3, 6), whiteDragonMat);
        snout.rotation.x = Math.PI;
        snout.position.y = -0.8;
        const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), whiteDragonMat);
        skull.position.y = 0.4;
        const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.4, 5), iceBladeMat);
        hornL.position.set(-0.62, 1.1, 0);
        hornL.rotation.z = 0.45;
        const hornR = hornL.clone();
        hornR.position.x = 0.62;
        hornR.rotation.z = -0.45;
        const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38d9ff }));
        eyeL.position.set(-0.48, 0.2, 0.55);
        const eyeR = eyeL.clone();
        eyeR.position.x = 0.48;
        dHead.add(snout, skull, hornL, hornR, eyeL, eyeR);
        sg.add(dHead);

        return { group: sg, dragonHead: dHead };
      }

      const swordAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
      for (let i = 0; i < 4; i++) {
        const sw = buildDragonIceSword();
        sw.angle = swordAngles[i];
        sw.group.position.set(Math.cos(sw.angle) * 4.4, 24, Math.sin(sw.angle) * 4.4);
        swordOrbitGroup.add(sw.group);
        swords.push(sw);
      }

      // Thêm 10 Cây Băng Kiếm Nhỏ sắc bén (xuất hiện vòng quanh trên không & đồng loạt đâm thẳng tới kẻ địch!)
      const smallSwordGroup = new THREE.Group();
      smallSwordGroup.visible = false;
      root.add(smallSwordGroup);
      const smallSwords = [];
      for (let j = 0; j < 10; j++) {
        const sg = new THREE.Group();
        const sBlade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.2, 0.09), iceBladeMat);
        const sTip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.85, 4), iceBladeMat);
        sTip.rotation.x = Math.PI;
        sTip.rotation.y = Math.PI / 4;
        sTip.position.y = -2.0;
        const sGuard = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.18), whiteDragonMat);
        sGuard.position.y = 1.65;
        sg.add(sBlade, sTip, sGuard);
        const a = (j / 10) * Math.PI * 2 + 0.31;
        const elev = (j % 2 === 0 ? 1.6 : -1.2);
        smallSwordGroup.add(sg);
        smallSwords.push({
          group: sg,
          angle: a,
          elev,
          launchDelay: j * 0.04,
          hit: false,
        });
      }

      // Cơn Lốc Xoáy Bão Tuyết Vòng Đầu Rồng (hiện ra ở Pha 2 khi 4 kiếm xoay cực nhanh!)
      const tornadoGroup = new THREE.Group();
      const tornadoMat = new THREE.MeshBasicMaterial({
        color: 0xd9f7ff,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 1.6, 12.5, 22, 1, true), tornadoMat);
      funnel.position.y = 6.2;
      tornadoGroup.add(funnel);

      const vortexDragons = [];
      for (let k = 0; k < 2; k++) {
        const vd = new EasternDragon({
          primaryColor: 0xd9f7ff,
          bellyColor: 0xffffff,
          eyeColor: 0x38d9ff,
          hornColor: 0xffffff,
          scale: 0.78,
          segmentCount: 14,
          segSpacing: 0.42,
        });
        this.scene.add(vd.root);
        vortexDragons.push(vd);
      }
      const extraDragons = new THREE.Group();
      extraDragons.add(vortexDragons[0].root, vortexDragons[1].root);
      extraDragons.visible = false;
      this.scene.add(extraDragons);

      tornadoGroup.visible = false;
      root.add(tornadoGroup);

      const headPos = new THREE.Vector3();
      const lookPos = new THREE.Vector3();
      let planted = false;
      let pierced = false;
      let spinAngle = 0;

      return this._add({
        obj: root,
        extraObj: extraDragons,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const tgt = targetGetter();
          root.position.set(tgt.x, 0, tgt.z);

          if (t < 0.95) {
            // Pha 1 (0 -> 0.95s): 4 đại kiếm đầu rồng trắng phóng từ trên trời cắm xuống chặn 4 hướng!
            const p = Math.min(1, t / 0.8);
            const ease = p * p * p;
            for (let i = 0; i < 4; i++) {
              const sw = swords[i];
              sw.group.position.set(Math.cos(sw.angle) * 4.4, 24 - ease * 19.6, Math.sin(sw.angle) * 4.4);
            }
            if (p >= 1 && !planted) {
              planted = true;
              vfx.spawnShockwave(tgt, 0xb8f2ff, 8.2, 0.5);
              vfx.spawnParticleBurst(tgt, 0xffffff, 36, 10, 0.72, 0.6);
              if (callbacks && callbacks.onTrapHit) callbacks.onTrapHit();
            }
          } else if (t < 2.85) {
            // Pha 2 (0.95 -> 2.85s): 4 kiếm xoay cực nhanh tạo Cơn Lốc Bão Tuyết Đầu Rồng cuốn địch bay lên!
            const p = (t - 0.95) / 1.9;
            const spinSpeed = 2.5 + p * 16.5;
            spinAngle += dt * spinSpeed;
            swordOrbitGroup.rotation.y = spinAngle;

            tornadoGroup.visible = true;
            tornadoGroup.rotation.y = -spinAngle * 0.85;
            tornadoMat.opacity = 0.18 + Math.sin(p * Math.PI) * 0.25;

            const liftY = Math.sin(Math.min(1, p * 1.15) * Math.PI * 0.5) * 6.2;
            if (callbacks && callbacks.onTargetLift) callbacks.onTargetLift(liftY);

            // 2 vòng đầu rồng tuyết trắng cuộn xoáy trong lốc bão tuyết
            extraDragons.visible = true;
            for (let k = 0; k < 2; k++) {
              const a = spinAngle * 0.6 + k * Math.PI;
              const r = 3.2 + k * 1.1;
              const y = 2.0 + liftY * 0.65 + k * 2.2;
              headPos.set(tgt.x + Math.cos(a) * r, y, tgt.z + Math.sin(a) * r);
              lookPos.set(tgt.x + Math.cos(a + 0.45) * r, y + 0.5, tgt.z + Math.sin(a + 0.45) * r);
              vortexDragons[k].updatePose(headPos, lookPos, 1.0, t, 0.44);
            }
          } else if (t < 3.95) {
            // Pha 3 (2.85 -> 3.95s): Lốc tan, 4 đại kiếm trở về dạng kiếm thường + 10 cây kiếm nhỏ đồng loạt đâm xuyên kẻ địch trên không!
            tornadoGroup.visible = false;
            extraDragons.visible = false;
            swordOrbitGroup.rotation.y = 0;
            smallSwordGroup.visible = true;

            const p = (t - 2.85) / 1.1;
            const aimY = 6.2;
            if (callbacks && callbacks.onTargetLift) callbacks.onTargetLift(aimY);

            for (let i = 0; i < 4; i++) {
              const sw = swords[i];
              sw.dragonHead.visible = false;
              const a = sw.angle;
              if (p < 0.42) {
                const q = p / 0.42;
                const rad = 4.4 + q * 3.8;
                sw.group.position.set(Math.cos(a) * rad, 4.4 + q * (aimY - 4.4), Math.sin(a) * rad);
                sw.group.lookAt(tgt.x, aimY, tgt.z);
                sw.group.rotateX(-Math.PI / 2);
              } else {
                const q = Math.min(1, (p - 0.42) / 0.42);
                const ease = q * q;
                const rad = 8.2 * (1 - ease);
                sw.group.position.set(Math.cos(a) * rad, aimY, Math.sin(a) * rad);
                sw.group.lookAt(tgt.x, aimY, tgt.z);
                sw.group.rotateX(-Math.PI / 2);
              }
            }

            // 10 cây kiếm nhỏ hiện thành vòng tròn trên không rồi phóng đâm xuyên liên hoàn vào kẻ địch!
            for (let j = 0; j < 10; j++) {
              const sm = smallSwords[j];
              const a = sm.angle;
              if (p < 0.35) {
                const q = p / 0.35;
                const rad = 9.2;
                sm.group.position.set(Math.cos(a) * rad, aimY + sm.elev, Math.sin(a) * rad);
                sm.group.scale.setScalar(q);
                sm.group.lookAt(tgt.x, aimY, tgt.z);
                sm.group.rotateX(-Math.PI / 2);
              } else {
                const localT = Math.max(0, p - 0.35 - sm.launchDelay);
                const q = Math.min(1, localT / 0.34);
                const ease = q * q;
                const rad = 9.2 * (1 - ease);
                sm.group.scale.setScalar(1);
                sm.group.position.set(Math.cos(a) * rad, aimY + sm.elev * (1 - ease), Math.sin(a) * rad);
                sm.group.lookAt(tgt.x, aimY, tgt.z);
                sm.group.rotateX(-Math.PI / 2);
                if (q >= 1 && !sm.hit) {
                  sm.hit = true;
                  sm.group.visible = false;
                  vfx.spawnParticleBurst(new THREE.Vector3(tgt.x, aimY, tgt.z), 0xa8ecff, 8, 8, 0.5, 0.35);
                  if (callbacks && callbacks.onSmallSwordHit) callbacks.onSmallSwordHit(j);
                }
              }
            }

            if (p >= 0.84 && !pierced) {
              pierced = true;
              const hitAir = new THREE.Vector3(tgt.x, aimY, tgt.z);
              vfx.spawnShockwave(tgt, 0xb8f2ff, 13.5, 0.65);
              vfx.spawnParticleBurst(hitAir, 0xffffff, 58, 15, 0.85, 0.8);
              vfx.spawnParticleBurst(hitAir, 0x62d9ff, 38, 12, 0.72, 0.7);
              if (callbacks && callbacks.onImpact) callbacks.onImpact();
            }
          } else {
            const fadeP = Math.min(1, (t - 3.95) / (totalDur - 3.95));
            swordOrbitGroup.visible = false;
            smallSwordGroup.visible = false;
            if (callbacks && callbacks.onTargetLift) callbacks.onTargetLift(Math.max(0, 6.2 * (1 - fadeP * 1.3)));
          }

          if (t >= totalDur - 0.05 && callbacks && callbacks.onTargetLift) {
            callbacks.onTargetLift(0);
          }
        },
      });
    }

    /**
     * TANK E: Sóng chấn động tạo Khiên Nham
     */
    spawnGeoShieldCast(pos) {
      this.spawnShockwave(pos, 0xf2c14e, 5.4, 0.48);
      this.spawnParticleBurst(new THREE.Vector3(pos.x, 0.8, pos.z), 0xffd56b, 26, 7.5, 0.55, 0.55);
    }

    /**
     * TANK Q — THIÊN TINH GIÁNG THẾ: Thiên thạch nham thạch rực lửa xé khí quyển rơi hóa đá 2s
     */
    spawnGeoMeteorQ(targetGetter, onImpact) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const warnMat = new THREE.MeshBasicMaterial({
        map: this._circleTex,
        color: 0xf2ba49,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const warnCircle = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), warnMat);
      warnCircle.rotation.x = -Math.PI / 2;
      warnCircle.position.y = 0.06;
      root.add(warnCircle);

      const meteorGroup = new THREE.Group();
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.75, 1),
        new THREE.MeshStandardMaterial({
          color: 0x453118,
          emissive: 0xe68a19,
          emissiveIntensity: 0.68,
          roughness: 0.72,
          flatShading: true,
        })
      );
      const aura = new THREE.Mesh(
        new THREE.DodecahedronGeometry(3.0, 0),
        new THREE.MeshBasicMaterial({
          color: 0xffd252,
          wireframe: true,
          transparent: true,
          opacity: 0.78,
        })
      );
      // Vỏ lửa xé khí quyển phía sau thiên thạch
      const flameCone = new THREE.Mesh(
        new THREE.ConeGeometry(3.4, 11.5, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff7b1f,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      flameCone.position.y = 5.4;
      meteorGroup.add(rock, aura, flameCone);
      meteorGroup.position.set(0, 26, 0);
      root.add(meteorGroup);

      let impacted = false;
      const fallDur = 0.72;
      return this._add({
        obj: root,
        age: 0,
        duration: fallDur + 0.65,
        update(dt) {
          const t = this.age;
          warnCircle.rotation.z += dt * 2.5;
          if (!impacted) {
            const live = targetGetter();
            root.position.set(live.x, 0, live.z);
            const p = Math.min(1, t / fallDur);
            const ease = p * p;
            meteorGroup.position.y = 26 - ease * 24.4;
            rock.rotation.x += dt * 3.5;
            rock.rotation.y += dt * 2.4;
            aura.rotation.y -= dt * 2.2;
            if (p >= 1) {
              impacted = true;
              meteorGroup.visible = false;
              vfx.spawnShockwave(live, 0xf2c14e, 11.8, 0.65);
              vfx.spawnShockwave(live, 0xfff0b3, 7.6, 0.45);
              vfx.spawnParticleBurst(live, 0xf5c34c, 54, 14, 0.88, 0.8);
              if (onImpact) onImpact();
            }
          } else {
            warnMat.opacity = Math.max(0, (1 - (t - fallDur) / 0.65) * 0.78);
          }
        },
      });
    }

    /**
     * BUFF ATK Q: Pháp trận vòng tròn xoay lớn trên mặt đất, tự đổi màu theo hệ DPS
     */
    spawnBuffAtkCircleQ(pos, colorInt, duration) {
      const R = Game.Config.CONSTANTS.BUFF_CIRCLE_RADIUS;
      const group = new THREE.Group();
      group.position.set(pos.x, 0.05, pos.z);

      const mainMat = new THREE.MeshBasicMaterial({
        map: this._circleTex,
        color: colorInt,
        transparent: true,
        opacity: 0.58,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const mainPlane = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), mainMat);
      mainPlane.rotation.x = -Math.PI / 2;

      const innerMat = new THREE.MeshBasicMaterial({
        map: this._circleTex,
        color: colorInt,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const innerPlane = new THREE.Mesh(new THREE.PlaneGeometry(R * 1.25, R * 1.25), innerMat);
      innerPlane.rotation.x = -Math.PI / 2;
      innerPlane.position.y = 0.02;

      const rimMat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const rimWall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.95, 32, 1, true), rimMat);
      rimWall.position.y = 0.48;

      group.add(mainPlane, innerPlane, rimWall);
      this.scene.add(group);

      return this._add({
        obj: group,
        age: 0,
        duration: duration || 10.0,
        update(dt) {
          mainPlane.rotation.z += dt * 0.85;
          innerPlane.rotation.z -= dt * 1.45;
          const pulse = 0.82 + Math.sin(this.age * 4) * 0.14;
          const fade = this.age > this.duration - 0.8 ? Math.max(0, (this.duration - this.age) / 0.8) : 1;
          mainMat.opacity = 0.58 * pulse * fade;
          innerMat.opacity = 0.32 * pulse * fade;
          rimMat.opacity = 0.24 * fade;
        },
      });
    }

    /**
     * HEAL E: Ánh sáng xanh ngọc bùng lên bao phủ toàn thân nhân vật rồi tan biến
     */
    spawnHealBurstE(targetGetter) {
      const group = new THREE.Group();
      const sphereMat = new THREE.MeshBasicMaterial({
        color: 0x5effb2,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const shell = new THREE.Mesh(new THREE.SphereGeometry(1.55, 18, 14), sphereMat);
      shell.position.y = 1.15;
      const colMat = new THREE.MeshBasicMaterial({
        color: 0x8dffcf,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 4.6, 16, 1, true), colMat);
      col.position.y = 2.3;
      group.add(shell, col);
      this.scene.add(group);

      const initPos = targetGetter();
      this.spawnParticleBurst(new THREE.Vector3(initPos.x, 1.0, initPos.z), 0x62ffae, 30, 5.5, 0.55, 0.75);
      this.spawnShockwave(initPos, 0x5effb2, 4.6, 0.55);

      return this._add({
        obj: group,
        age: 0,
        duration: 0.85,
        update() {
          const p = targetGetter();
          group.position.set(p.x, 0, p.z);
          const t = this.age / this.duration;
          shell.scale.setScalar(0.85 + t * 0.9);
          sphereMat.opacity = (1 - t) * 0.65;
          colMat.opacity = (1 - t) * 0.52;
        },
      });
    }

    /**
     * HEAL Q — CỬU THIÊN THÁNH QUANG TRỤ:
     * Tung cuốn sách ma pháp mở xoay giữa không trung + Cột ánh sáng phủ toàn sân + hạt sáng bay lên trời!
     */
    spawnHealPillarQ(castPos, duration) {
      const R = Game.Config.CONSTANTS.ARENA_RADIUS;
      const root = new THREE.Group();
      root.position.set(0, 0, 0);

      const outerWallMat = new THREE.MeshBasicMaterial({
        color: 0x52f2cf,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const outerPillar = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 28, 32, 1, true), outerWallMat);
      outerPillar.position.y = 14;

      const coreWallMat = new THREE.MeshBasicMaterial({
        color: 0xffe08a,
        transparent: true,
        opacity: 0.14,
        side: THREE.FrontSide,
        depthWrite: false,
      });
      const corePillar = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.5, 28, 24, 1, true), coreWallMat);
      corePillar.position.set(castPos.x, 14, castPos.z);

      const floorMat = new THREE.MeshBasicMaterial({
        map: this._circleTex,
        color: 0x62f7d4,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const floorDisk = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), floorMat);
      floorDisk.rotation.x = -Math.PI / 2;
      floorDisk.position.y = 0.06;

      const floatingBook = new THREE.Group();
      floatingBook.position.set(castPos.x, 1.85, castPos.z);
      const pageMat = new THREE.MeshStandardMaterial({
        color: 0xfff8dc,
        emissive: 0x7efce0,
        emissiveIntensity: 0.45,
        roughness: 0.4,
      });
      const coverMat = new THREE.MeshStandardMaterial({
        color: 0xb8862e,
        emissive: 0x3ab592,
        emissiveIntensity: 0.35,
        roughness: 0.35,
        metalness: 0.65,
      });
      const leftWing = new THREE.Group();
      const leftCover = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.92), coverMat);
      leftCover.position.set(-0.34, -0.03, 0);
      const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, 0.85), pageMat);
      leftP.position.set(-0.32, 0.01, 0);
      leftWing.add(leftCover, leftP);
      const rightWing = new THREE.Group();
      const rightCover = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.92), coverMat);
      rightCover.position.set(0.34, -0.03, 0);
      const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, 0.85), pageMat);
      rightP.position.set(0.32, 0.01, 0);
      rightWing.add(rightCover, rightP);
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.94), coverMat);
      const bookRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.18, 0.045, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0x62ffd0, transparent: true, opacity: 0.78 })
      );
      bookRing.rotation.x = Math.PI / 2;
      floatingBook.add(leftWing, rightWing, spine, bookRing);

      const pCount = 150;
      const pArr = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * R;
        pArr[i * 3] = Math.cos(a) * dist;
        pArr[i * 3 + 1] = Math.random() * 14;
        pArr[i * 3 + 2] = Math.sin(a) * dist;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
      const pMat = new THREE.PointsMaterial({
        map: this._glowTex,
        color: 0x98ffe2,
        size: 0.65,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const risingParticles = new THREE.Points(pGeo, pMat);

      root.add(outerPillar, corePillar, floorDisk, floatingBook, risingParticles);
      this.scene.add(root);

      return this._add({
        obj: root,
        age: 0,
        duration: duration || 4.0,
        update(dt) {
          const fadeIn = Math.min(1, this.age / 0.35);
          const fadeOut = this.age > this.duration - 0.55 ? Math.max(0, (this.duration - this.age) / 0.55) : 1;
          const alpha = fadeIn * fadeOut;

          outerWallMat.opacity = 0.08 * alpha;
          coreWallMat.opacity = 0.14 * alpha;
          floorMat.opacity = 0.22 * alpha;
          pMat.opacity = 0.86 * alpha;

          floorDisk.rotation.z += dt * 0.45;
          const tossP = Math.min(1, this.age / 0.45);
          const tossEase = 1 - Math.pow(1 - tossP, 3);
          const openAngle = 1.15 - tossEase * 0.95;
          leftWing.rotation.z = openAngle;
          rightWing.rotation.z = -openAngle;
          floatingBook.rotation.y += dt * 3.8;
          floatingBook.position.y = 1.85 + tossEase * 2.55 + Math.sin(this.age * 4) * 0.22 * tossEase;
          floatingBook.scale.setScalar(0.55 + 0.45 * fadeIn * fadeOut);

          const arr = pGeo.attributes.position.array;
          for (let i = 0; i < pCount; i++) {
            arr[i * 3 + 1] += dt * (4.2 + (i % 5) * 0.9);
            if (arr[i * 3 + 1] > 16) arr[i * 3 + 1] = 0.1;
          }
          pGeo.attributes.position.needsUpdate = true;
        },
      });
    }

    /**
     * Cập nhật toàn bộ hiệu ứng 3D và Floating Combat Text mỗi frame
     */
    update(dt, camera) {
      for (let i = this.effects.length - 1; i >= 0; i--) {
        const eff = this.effects[i];
        eff.age += dt;
        if (eff.update) eff.update(dt);
        if (eff.age >= eff.duration) {
          this._disposeObject(eff.obj);
          if (eff.extraObj) this._disposeObject(eff.extraObj);
          this.effects.splice(i, 1);
        }
      }

      if (camera && this.floatingLayer) {
        const width = global.innerWidth;
        const height = global.innerHeight;
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
          const ft = this.floatingTexts[i];
          ft.age += dt;
          if (ft.age >= ft.duration) {
            if (ft.el.parentNode) ft.el.parentNode.removeChild(ft.el);
            this.floatingTexts.splice(i, 1);
            continue;
          }
          ft.worldPos.y += ft.riseSpeed * dt * (1 - ft.age / ft.duration * 0.45);
          this._projVec.copy(ft.worldPos).project(camera);
          if (this._projVec.z > 1) {
            ft.el.style.opacity = '0';
            continue;
          }
          const sx = (this._projVec.x * 0.5 + 0.5) * width;
          const sy = (-this._projVec.y * 0.5 + 0.5) * height;
          const fade = ft.age > ft.duration * 0.65
            ? Math.max(0, 1 - (ft.age - ft.duration * 0.65) / (ft.duration * 0.35))
            : 1;
          const pop = ft.age < 0.12 ? 0.75 + (ft.age / 0.12) * 0.35 : 1.0;
          ft.el.style.left = sx.toFixed(1) + 'px';
          ft.el.style.top = sy.toFixed(1) + 'px';
          ft.el.style.opacity = fade.toFixed(2);
          ft.el.style.transform = `translate(-50%, -50%) scale(${pop.toFixed(2)})`;
        }
      }
    }

    clearAll() {
      for (let i = 0; i < this.effects.length; i++) {
        this._disposeObject(this.effects[i].obj);
        if (this.effects[i].extraObj) this._disposeObject(this.effects[i].extraObj);
      }
      this.effects.length = 0;
      for (let i = 0; i < this.floatingTexts.length; i++) {
        if (this.floatingTexts[i].el.parentNode) {
          this.floatingTexts[i].el.parentNode.removeChild(this.floatingTexts[i].el);
        }
      }
      this.floatingTexts.length = 0;
    }
  }

  Game.VFX = {
    VFXManager,
    EasternDragon,
  };
})(window);
