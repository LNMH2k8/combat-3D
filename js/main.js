/**
 * js/main.js
 * Điểm khởi chạy chính của game:
 * - PlayerInputController & NetworkInputController (tách biệt hoàn toàn khỏi CombatEngine để sẵn sàng cho PvP)
 * - CombatEngine (vòng lặp đối kháng 1v1, di chuyển, aimlock, hitstop, camera shake, thắng/thua)
 * - HUDController & UI Flow (Main Menu -> Chọn Độ Khó -> Pre-Match Loadout kèm 3D Preview -> Combat HUD -> Kết Quả)
 * - Three.js Renderer, Lock-On Third-Person Camera & Showcase Camera.
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  function formatNumber(n) {
    return Math.round(n).toLocaleString('vi-VN');
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return mm + ':' + ss;
  }

  /**
   * ============================================================================
   * 1. DECOUPLED INPUT CONTROLLERS (Local Player & Network PvP Stub)
   * ============================================================================
   */
  class PlayerInputController {
    constructor(canvasEl) {
      this.canvas = canvasEl;
      this.keys = Object.create(null);
      this.mouseDown = false;
      this.enabled = false;
      this._queue = {
        dash: false,
        basicClick: false,
        skillE: false,
        skillQ: false,
        switchSlot: -1,
      };
      this._bindEvents();
    }

    _bindEvents() {
      global.addEventListener('keydown', (e) => {
        if (!this.enabled) return;
        const code = e.code;
        this.keys[code] = true;

        if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
          if (code === 'Space') e.preventDefault();
          if (!e.repeat) this._queue.dash = true;
        } else if (code === 'KeyE' && !e.repeat) {
          this._queue.skillE = true;
        } else if (code === 'KeyQ' && !e.repeat) {
          this._queue.skillQ = true;
        } else if ((code === 'Digit1' || code === 'Numpad1') && !e.repeat) {
          this._queue.switchSlot = 0;
        } else if ((code === 'Digit2' || code === 'Numpad2') && !e.repeat) {
          this._queue.switchSlot = 1;
        } else if ((code === 'Digit3' || code === 'Numpad3') && !e.repeat) {
          this._queue.switchSlot = 2;
        } else if ((code === 'Digit4' || code === 'Numpad4') && !e.repeat) {
          this._queue.switchSlot = 3;
        }
      });

      global.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      global.addEventListener('blur', () => {
        this.reset();
      });

      if (this.canvas) {
        this.canvas.addEventListener('mousedown', (e) => {
          if (!this.enabled || e.button !== 0) return;
          this.mouseDown = true;
          this._queue.basicClick = true;
        });
        global.addEventListener('mouseup', (e) => {
          if (e.button === 0) this.mouseDown = false;
        });
        this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      }
    }

    reset() {
      for (const k in this.keys) this.keys[k] = false;
      this.mouseDown = false;
      this._queue.dash = false;
      this._queue.basicClick = false;
      this._queue.skillE = false;
      this._queue.skillQ = false;
      this._queue.switchSlot = -1;
    }

    queueDash() { if (this.enabled) this._queue.dash = true; }
    queueBasic() { if (this.enabled) this._queue.basicClick = true; }
    queueSkillE() { if (this.enabled) this._queue.skillE = true; }
    queueSkillQ() { if (this.enabled) this._queue.skillQ = true; }
    queueSwitch(slot) { if (this.enabled) this._queue.switchSlot = slot; }

    computeInput() {
      let moveX = 0;
      let moveZ = 0;
      if (this.enabled) {
        if (this.keys.KeyW || this.keys.ArrowUp) moveZ += 1;
        if (this.keys.KeyS || this.keys.ArrowDown) moveZ -= 1;
        if (this.keys.KeyD || this.keys.ArrowRight) moveX += 1;
        if (this.keys.KeyA || this.keys.ArrowLeft) moveX -= 1;
        const len = Math.hypot(moveX, moveZ);
        if (len > 1) {
          moveX /= len;
          moveZ /= len;
        }
      }

      const frame = {
        moveX,
        moveZ,
        dash: this._queue.dash,
        basicAttack: this.enabled && (this.mouseDown || this._queue.basicClick),
        skillE: this._queue.skillE,
        skillQ: this._queue.skillQ,
        switchSlot: this._queue.switchSlot,
      };

      this._queue.dash = false;
      this._queue.basicClick = false;
      this._queue.skillE = false;
      this._queue.skillQ = false;
      this._queue.switchSlot = -1;
      return frame;
    }
  }

  /**
   * Khung Adapter sẵn sàng cho PvP Online (WebSocket / Firebase / WebRTC):
   * Chỉ cần thay AIController bằng NetworkInputController khi tích hợp backend.
   */
  class NetworkInputController {
    constructor() {
      this._latestFrame = {
        moveX: 0,
        moveZ: 0,
        dash: false,
        basicAttack: false,
        skillE: false,
        skillQ: false,
        switchSlot: -1,
      };
    }
    pushRemoteFrame(frame) {
      if (frame) this._latestFrame = Object.assign({}, this._latestFrame, frame);
    }
    computeInput() {
      const f = Object.assign({}, this._latestFrame);
      this._latestFrame.dash = false;
      this._latestFrame.skillE = false;
      this._latestFrame.skillQ = false;
      this._latestFrame.switchSlot = -1;
      return f;
    }
  }

  /**
   * ============================================================================
   * 2. COMBAT ENGINE (1v1 Solo Action Combat Core)
   * ============================================================================
   */
  class CombatEngine {
    constructor(scene, arena, vfx, callbacks) {
      this.scene = scene;
      this.arena = arena;
      this.vfx = vfx;
      this.callbacks = callbacks || {};

      this.active = false;
      this.paused = false;
      this.ended = false;
      this.matchTime = 0;
      this.hitstopTimer = 0;
      this.shakeIntensity = 0;

      this.playerTeam = null;
      this.botTeam = null;
      this.playerController = null;
      this.botController = null;

      this.executor = new Game.Skills.SkillExecutor({
        vfx: this.vfx,
        audio: Game.Audio,
        isMatchRunning: () => this.active && !this.ended && !this.paused,
        onUltimateCast: (team, charCfg, skyCfg, skyDur) => {
          if (skyCfg && this.arena) {
            this.arena.setSkyMood(skyCfg, skyDur, team.isBot ? 1 : 2);
          }
          if (this.callbacks.onUltimateBanner) {
            this.callbacks.onUltimateBanner(team, charCfg);
          }
        },
        onDomainMode: (mode, dur) => {
          if (this.arena && typeof this.arena.setDomainMode === 'function') {
            this.arena.setDomainMode(mode, dur);
          }
        },
        onCameraShake: (amount) => {
          this.shakeIntensity = Math.min(1.5, Math.max(this.shakeIntensity, amount));
        },
        onHitstop: (sec) => {
          this.hitstopTimer = Math.max(this.hitstopTimer, sec);
        },
      });
    }

    _spawnTeamRigs(roster, isBot) {
      const rigs = [];
      for (let i = 0; i < roster.length; i++) {
        const rig = Game.Models.createCharacterModel(roster[i], isBot);
        rig.root.visible = i === 0;
        this.scene.add(rig.root);
        rigs.push(rig);
      }
      return rigs;
    }

    _removeTeamRigs(team) {
      if (!team || !team.rigs) return;
      for (let i = 0; i < team.rigs.length; i++) {
        const rig = team.rigs[i];
        if (!rig) continue;
        if (typeof rig.dispose === 'function') {
          rig.dispose();
        } else if (rig.root && rig.root.parent) {
          rig.root.parent.remove(rig.root);
        }
      }
    }

    startMatch(playerLoadout, botLoadout, difficulty, playerController, pvpOptions) {
      this.cleanup();
      const pvp = pvpOptions || null;
      this.pvpRole = pvp ? pvp.role : null; // null (PvE) | 'host' | 'guest'
      this.onActionEvent = pvp && pvp.onActionEvent ? pvp.onActionEvent : null;
      this._guestInputAccum = 0;
      this._hostSyncAccum = 0;

      const pRoster = Game.Config.buildTeamRoster(playerLoadout.dpsElement, playerLoadout.buffBranch);
      const bRoster = Game.Config.buildTeamRoster(botLoadout.dpsElement, botLoadout.buffBranch);

      const pRigs = this._spawnTeamRigs(pRoster, false);
      const bRigs = this._spawnTeamRigs(bRoster, true);

      // Trong PvP: Host đứng tại +Z (yaw PI), Guest đứng tại -Z (yaw 0);
      // mỗi máy luôn gán bản thân là playerTeam (HUD dưới, camera sau lưng) và đối thủ là botTeam (HUD trên).
      const localAtSouth = this.pvpRole !== 'guest';

      this.playerTeam = new Game.Skills.TeamState({
        id: this.pvpRole === 'guest' ? 'guest' : 'player',
        isBot: false,
        dpsElement: playerLoadout.dpsElement,
        buffBranch: playerLoadout.buffBranch,
        rigs: pRigs,
        startX: 0,
        startZ: localAtSouth ? 9.5 : -9.5,
        startYaw: localAtSouth ? Math.PI : 0,
      });

      this.botTeam = new Game.Skills.TeamState({
        id: this.pvpRole === 'host' ? 'guest' : this.pvpRole === 'guest' ? 'host' : 'bot',
        isBot: true,
        dpsElement: botLoadout.dpsElement,
        buffBranch: botLoadout.buffBranch,
        rigs: bRigs,
        startX: 0,
        startZ: localAtSouth ? -9.5 : 9.5,
        startYaw: localAtSouth ? 0 : Math.PI,
      });

      this.playerController = playerController;
      if (this.pvpRole === 'host') {
        this.botController = pvp.remoteController || new NetworkInputController();
      } else if (this.pvpRole === 'guest') {
        this.botController = null;
      } else {
        this.botController = new Game.AI.AIController(difficulty);
      }

      this.matchTime = 0;
      this.hitstopTimer = 0;
      this.shakeIntensity = 0;
      this.active = true;
      this.paused = false;
      this.ended = false;
      if (this.arena) this.arena.resetSky();
    }

    /**
     * Đóng gói trạng thái 1 đội thành JSON gọn nhẹ để Host gửi đồng bộ 20Hz cho Guest
     */
    serializeTeam(team) {
      return {
        slot: team.activeSlot,
        hp: team.hp,
        shield: team.shield,
        shieldMax: team.shieldMax,
        shieldTimer: team.shieldTimer,
        swCd: team.switchCooldown,
        dCd: team.dashCooldown,
        dTimer: team.dashTimer,
        combo: team.comboIndex,
        regen: team.regenTimer,
        cds: team.cooldowns.map((c) => [Number(c.e.toFixed(2)), Number(c.q.toFixed(2))]),
        x: Number(team.pos.x.toFixed(3)),
        z: Number(team.pos.z.toFixed(3)),
        yaw: Number(team.yaw.toFixed(3)),
        liftY: Number((team.domainLiftY || 0).toFixed(3)),
        spd: Number((team.speedRatio || 0).toFixed(2)),
        stats: team.stats,
        buffs: {
          fbC: team.buffs.fireBladeCharges,
          fbT: team.buffs.fireBladeTimer,
          lsT: team.buffs.lightningSpeedTimer,
          baT: team.buffs.buffAtkSpeedTimer,
          brT: team.buffs.boostedRegenTimer,
          woT: team.buffs.waterOrbsTimer,
          hpT: team.buffs.healPillarTimer,
          gfT: team.buffs.goldenFireAuraTimer,
          wiT: team.buffs.whiteIceAuraTimer,
          dcT: team.buffs.domainCastLockTimer,
          ac: team.buffs.atkCircle
            ? {
                x: team.buffs.atkCircle.pos.x,
                z: team.buffs.atkCircle.pos.z,
                t: team.buffs.atkCircle.timer,
                d: team.buffs.atkCircle.duration,
                r: team.buffs.atkCircle.radius,
                c: team.buffs.atkCircle.colorInt,
              }
            : null,
        },
        debuffs: {
          dlT: team.debuffs.domainLockTimer,
          peT: team.debuffs.petrifyTimer,
          frT: team.debuffs.freezeTimer,
          roT: team.debuffs.rootTimer,
          poT: team.debuffs.poisonTimer,
          slT: team.debuffs.slowTimer,
          asT: team.debuffs.atkSlowTimer,
        },
      };
    }

    /**
     * Guest áp dụng snapshot đồng bộ từ Host vào đội tương ứng
     */
    applyTeamSnapshot(team, snap) {
      if (!team || !snap) return;
      if (team.activeSlot !== snap.slot) {
        team.activeSlot = snap.slot;
        team.syncRigVisibility();
      }
      team.hp = snap.hp;
      team.shield = snap.shield;
      team.shieldMax = snap.shieldMax;
      team.shieldTimer = snap.shieldTimer;
      team.switchCooldown = snap.swCd;
      team.dashCooldown = snap.dCd;
      team.dashTimer = snap.dTimer;
      team.comboIndex = snap.combo;
      team.regenTimer = snap.regen;
      if (Array.isArray(snap.cds)) {
        for (let i = 0; i < 4; i++) {
          team.cooldowns[i].e = snap.cds[i][0];
          team.cooldowns[i].q = snap.cds[i][1];
        }
      }
      // Nội suy nhẹ vị trí để chuyển động mượt mà qua mạng
      team.pos.x += (snap.x - team.pos.x) * 0.55;
      team.pos.z += (snap.z - team.pos.z) * 0.55;
      team.yaw = snap.yaw;
      team.domainLiftY = snap.liftY || 0;
      team.speedRatio = snap.spd || 0;
      if (snap.stats) team.stats = Object.assign({}, snap.stats);

      const sb = snap.buffs;
      if (sb) {
        team.buffs.fireBladeCharges = sb.fbC;
        team.buffs.fireBladeTimer = sb.fbT;
        team.buffs.lightningSpeedTimer = sb.lsT;
        team.buffs.buffAtkSpeedTimer = sb.baT;
        team.buffs.boostedRegenTimer = sb.brT;
        team.buffs.waterOrbsTimer = sb.woT;
        team.buffs.healPillarTimer = sb.hpT;
        team.buffs.goldenFireAuraTimer = sb.gfT;
        team.buffs.whiteIceAuraTimer = sb.wiT;
        team.buffs.domainCastLockTimer = sb.dcT;
        team.buffs.atkCircle = sb.ac
          ? {
              pos: new THREE.Vector3(sb.ac.x, 0, sb.ac.z),
              timer: sb.ac.t,
              duration: sb.ac.d,
              radius: sb.ac.r,
              colorInt: sb.ac.c,
            }
          : null;
      }
      const sd = snap.debuffs;
      if (sd) {
        team.debuffs.domainLockTimer = sd.dlT;
        team.debuffs.petrifyTimer = sd.peT;
        team.debuffs.freezeTimer = sd.frT;
        team.debuffs.rootTimer = sd.roT;
        team.debuffs.poisonTimer = sd.poT;
        team.debuffs.slowTimer = sd.slT;
        team.debuffs.atkSlowTimer = sd.asT;
      }
    }

    /**
     * Guest nhận gói STATE_SYNC từ Host
     */
    applyHostStateSync(msg) {
      if (this.pvpRole !== 'guest' || !this.active || !this.playerTeam || !this.botTeam) return;
      this.matchTime = msg.matchTime || this.matchTime;
      this.applyTeamSnapshot(this.playerTeam, msg.guest);
      this.applyTeamSnapshot(this.botTeam, msg.host);
      if (msg.ended && !this.ended) {
        this.ended = true;
        const guestWon = msg.winner === 'guest';
        const loserRig = (guestWon ? this.botTeam : this.playerTeam).getActiveRig();
        if (loserRig) loserRig.setAnimation('defeat', 99);
        if (Game.Audio) Game.Audio.playMatchEnd(guestWon);
        if (this.callbacks.onMatchEnd) {
          this.callbacks.onMatchEnd({
            victory: guestWon,
            duration: this.matchTime,
            stats: Object.assign({}, this.playerTeam.stats),
          });
        }
      }
    }

    /**
     * Guest phát lại hiệu ứng 3D & âm thanh từ sự kiện thực thi của Host để 2 màn hình khớp hoàn toàn
     */
    replayHostActionEvent(ev) {
      if (this.pvpRole !== 'guest' || !this.active || !this.playerTeam || !this.botTeam) return;
      const actor = ev.actor === 'guest' ? this.playerTeam : this.botTeam;
      const opponent = actor === this.playerTeam ? this.botTeam : this.playerTeam;

      if (ev.kind === 'switch') {
        actor.switchCooldown = 0;
        this.executor.trySwitch(actor, ev.slot);
      } else if (ev.kind === 'dash') {
        const elem = Game.Config.ELEMENTS[actor.getActiveConfig().element] || Game.Config.ELEMENTS.fire;
        if (this.vfx) this.vfx.spawnDashTrail(actor.pos, actor.yaw, elem.colorInt);
        if (Game.Audio) Game.Audio.playDash();
      } else if (ev.kind === 'basic') {
        actor.attackCooldown = 0;
        this.executor.executeBasicAttack(actor, opponent);
      } else if (ev.kind === 'e') {
        actor.getActiveCooldowns().e = 0;
        this.executor.executeSkillE(actor, opponent);
      } else if (ev.kind === 'q') {
        actor.getActiveCooldowns().q = 0;
        this.executor.executeSkillQ(actor, opponent, this.matchTime);
      }
    }

    cleanup() {
      this._removeTeamRigs(this.playerTeam);
      this._removeTeamRigs(this.botTeam);
      this.playerTeam = null;
      this.botTeam = null;
      this.active = false;
      this.paused = false;
      this.ended = false;
      if (this.vfx) this.vfx.clearAll();
      if (this.arena) this.arena.resetSky();
    }

    /**
     * Xử lý 1 InputFrame cho một đội (áp dụng y hệt cho cả Player lẫn Bot / PvP!)
     */
    _processTeamInput(team, opponent, input, dt) {
      const C = Game.Config.CONSTANTS;
      if (!team.isAlive()) {
        team.speedRatio = 0;
        return;
      }

      const actorTag = team.isBot ? 'guest' : 'host';

      // 1. Chuyển đổi nhân vật (1-4)
      if (input.switchSlot >= 0 && input.switchSlot <= 3) {
        if (this.executor.trySwitch(team, input.switchSlot) && this.onActionEvent) {
          this.onActionEvent({ actor: actorTag, kind: 'switch', slot: input.switchSlot });
        }
      }

      // Tính hệ trục tiến/lùi/trái/phải khóa mục tiêu (Lock-On basis)
      let fx = opponent.pos.x - team.pos.x;
      let fz = opponent.pos.z - team.pos.z;
      const dist = Math.hypot(fx, fz);
      if (dist > 0.001) {
        fx /= dist;
        fz /= dist;
      } else {
        fx = 0;
        fz = team.isBot ? 1 : -1;
      }
      // Vector sang phải theo quy tắc bàn tay phải: fwd × up = (-fz, 0, fx)
      const rx = -fz;
      const rz = fx;

      // 2. Lướt / Né nhanh (Space / Shift)
      if (input.dash && team.dashCooldown <= 0 && !team.isHardCC() && !team.isRooted()) {
        let dirX = fx * input.moveZ + rx * input.moveX;
        let dirZ = fz * input.moveZ + rz * input.moveX;
        const dLen = Math.hypot(dirX, dirZ);
        if (dLen > 0.05) {
          dirX /= dLen;
          dirZ /= dLen;
        } else {
          // Không bấm hướng -> lướt né ngang nhanh
          dirX = rx;
          dirZ = rz;
        }
        team.dashDir.set(dirX, 0, dirZ);
        team.dashTimer = C.DASH_DURATION;
        team.dashCooldown = C.DASH_COOLDOWN;
        team.yaw = Math.atan2(dirX, dirZ);

        const elem = Game.Config.ELEMENTS[team.getActiveConfig().element] || Game.Config.ELEMENTS.fire;
        if (this.vfx) this.vfx.spawnDashTrail(team.pos, team.yaw, elem.colorInt);
        if (Game.Audio) Game.Audio.playDash();
        if (this.onActionEvent) this.onActionEvent({ actor: actorTag, kind: 'dash' });
      }

      // 3. Di chuyển trên mặt sân bát giác
      if (team.isHardCC() || team.isRooted()) {
        team.speedRatio = 0;
      } else if (team.dashTimer > 0) {
        const step = C.DASH_SPEED * dt;
        team.pos.x += team.dashDir.x * step;
        team.pos.z += team.dashDir.z * step;
        team.speedRatio = 1.4;
      } else {
        let wx = fx * input.moveZ + rx * input.moveX;
        let wz = fz * input.moveZ + rz * input.moveX;
        const mLen = Math.hypot(wx, wz);
        if (mLen > 0.05) {
          wx /= mLen;
          wz /= mLen;
          const speed = C.BASE_MOVE_SPEED * team.getMoveSpeedMultiplier();
          team.pos.x += wx * speed * dt;
          team.pos.z += wz * speed * dt;
          team.speedRatio = Math.min(1.35, mLen * team.getMoveSpeedMultiplier());

          // Xoay mượt hướng chạy (khi không đang tung đòn)
          if (team.attackCooldown <= 0.05) {
            const targetYaw = Math.atan2(wx, wz);
            let diff = targetYaw - team.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            team.yaw += diff * Math.min(1, dt * 13);
          }
        } else {
          team.speedRatio = 0;
          // Đứng yên -> tự hướng mặt về đối thủ (Aimlock)
          const targetYaw = Math.atan2(fx, fz);
          let diff = targetYaw - team.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          team.yaw += diff * Math.min(1, dt * 10);
        }
      }

      // Giới hạn không rơi khỏi lôi đài bát giác
      const maxR = C.ARENA_SAFE_RADIUS;
      const curR = Math.hypot(team.pos.x, team.pos.z);
      if (curR > maxR) {
        team.pos.x = (team.pos.x / curR) * maxR;
        team.pos.z = (team.pos.z / curR) * maxR;
      }

      // 4. Kỹ năng Q -> Kỹ năng E -> Đánh thường (ưu tiên kỹ năng)
      if (input.skillQ) {
        if (this.executor.executeSkillQ(team, opponent, this.matchTime) && this.onActionEvent) {
          this.onActionEvent({ actor: actorTag, kind: 'q' });
        }
      } else if (input.skillE) {
        if (this.executor.executeSkillE(team, opponent) && this.onActionEvent) {
          this.onActionEvent({ actor: actorTag, kind: 'e' });
        }
      } else if (input.basicAttack) {
        if (this.executor.executeBasicAttack(team, opponent) && this.onActionEvent) {
          this.onActionEvent({ actor: actorTag, kind: 'basic' });
        }
      }
    }

    _clampToArena(team) {
      const maxR = Game.Config.CONSTANTS.ARENA_SAFE_RADIUS;
      const curR = Math.hypot(team.pos.x, team.pos.z);
      if (curR > maxR) {
        team.pos.x = (team.pos.x / curR) * maxR;
        team.pos.z = (team.pos.z / curR) * maxR;
      }
    }

    /**
     * Tách va chạm nhẹ giữa 2 võ sĩ để không xuyên vào nhau và giữ cả 2 trong lôi đài bát giác
     */
    _resolveFighterSeparation() {
      const a = this.playerTeam;
      const b = this.botTeam;
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const dist = Math.hypot(dx, dz);
      const minDist = 1.55;
      if (dist > 0.0001 && dist < minDist) {
        const push = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        b.pos.x += nx * push;
        b.pos.z += nz * push;
      }
      this._clampToArena(a);
      this._clampToArena(b);
    }

    step(dt, elapsed) {
      if (!this.active || this.paused) return;

      // Giảm chấn rung màn hình
      if (this.shakeIntensity > 0) {
        this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
      }

      // Hitstop (khựng khung hình ~32ms khi trúng chiêu nặng tạo cảm giác lực đánh)
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        return;
      }

      if (!this.ended) {
        if (this.pvpRole === 'guest') {
          // Chế độ PvP Khách: thu thập Input cục bộ và gửi về Chủ phòng (Host xử lý mô phỏng gốc)
          const gInput = this.playerController.computeInput(dt, this.playerTeam, this.botTeam, this.matchTime);
          this._guestInputAccum += dt;
          const hasAction = gInput.dash || gInput.skillE || gInput.skillQ || gInput.switchSlot >= 0 || gInput.basicAttack;
          if ((hasAction || this._guestInputAccum >= 0.04) && this.callbacks.onGuestInput) {
            this._guestInputAccum = 0;
            this.callbacks.onGuestInput(gInput);
          }
        } else {
          this.matchTime += dt;

          // Cập nhật bộ đếm CD, Buff/Debuff, Nội tại hồi máu
          this.executor.updateTeamTimers(this.playerTeam, dt);
          this.executor.updateTeamTimers(this.botTeam, dt);

          // Thu thập lệnh từ 2 Input Controller độc lập (PvE AI hoặc PvP Guest NetworkInputController)
          const pInput = this.playerController.computeInput(dt, this.playerTeam, this.botTeam, this.matchTime);
          const bInput = this.botController.computeInput(dt, this.botTeam, this.playerTeam, this.matchTime);

          this._processTeamInput(this.playerTeam, this.botTeam, pInput, dt);
          this._processTeamInput(this.botTeam, this.playerTeam, bInput, dt);
          this._resolveFighterSeparation();

          // Kiểm tra kết thúc trận đấu
          if (!this.playerTeam.isAlive() || !this.botTeam.isAlive()) {
            this.ended = true;
            const playerWon = this.playerTeam.isAlive() && !this.botTeam.isAlive();
            const loserRig = (playerWon ? this.botTeam : this.playerTeam).getActiveRig();
            if (loserRig) loserRig.setAnimation('defeat', 99);
            if (Game.Audio) Game.Audio.playMatchEnd(playerWon);
            if (this.pvpRole === 'host' && this.callbacks.onHostSync) {
              this.callbacks.onHostSync({
                type: 'STATE_SYNC',
                matchTime: this.matchTime,
                ended: true,
                winner: playerWon ? 'host' : 'guest',
                host: this.serializeTeam(this.playerTeam),
                guest: this.serializeTeam(this.botTeam),
              });
            }
            if (this.callbacks.onMatchEnd) {
              this.callbacks.onMatchEnd({
                victory: playerWon,
                duration: this.matchTime,
                stats: Object.assign({}, this.playerTeam.stats),
              });
            }
          } else if (this.pvpRole === 'host' && this.callbacks.onHostSync) {
            this._hostSyncAccum += dt;
            if (this._hostSyncAccum >= 0.05) {
              this._hostSyncAccum = 0;
              this.callbacks.onHostSync({
                type: 'STATE_SYNC',
                matchTime: this.matchTime,
                ended: false,
                host: this.serializeTeam(this.playerTeam),
                guest: this.serializeTeam(this.botTeam),
              });
            }
          }
        }
      }

      // Đồng bộ vị trí (kể cả độ cao bay trong Lãnh Địa) & cập nhật hoạt ảnh 3D cho cả 2 đội
      [this.playerTeam, this.botTeam].forEach((team) => {
        const rig = team.getActiveRig();
        if (!rig) return;
        rig.root.position.set(team.pos.x, team.domainLiftY || 0, team.pos.z);
        rig.root.rotation.y = team.yaw;
        rig.update(dt, elapsed, team.getVisualState());
      });
    }
  }

  /**
   * ============================================================================
   * 3. HUD CONTROLLER (Cập nhật giao diện chiến đấu mượt mà ở 60 FPS)
   * ============================================================================
   */
  class HUDController {
    constructor(inputController) {
      this.input = inputController;
      this._statusTimer = 0;
      this._lastActiveSlot = -1;
      this._ultBannerTimeout = null;
      this.ringCircumference = 2 * Math.PI * 24;

      this.els = {
        matchTimer: document.getElementById('match-timer'),
        botDiffTag: document.getElementById('bot-diff-tag'),
        botElemDot: document.getElementById('bot-elem-dot'),
        botActiveName: document.getElementById('bot-active-name'),
        botActiveRole: document.getElementById('bot-active-role'),
        botHpTrail: document.getElementById('bot-hp-trail'),
        botHpFill: document.getElementById('bot-hp-fill'),
        botShieldFill: document.getElementById('bot-shield-fill'),
        botHpText: document.getElementById('bot-hp-text'),
        botShieldText: document.getElementById('bot-shield-text'),
        botStatusTray: document.getElementById('bot-status-tray'),

        partyDock: document.getElementById('party-dock'),
        playerStatusTray: document.getElementById('player-status-tray'),
        playerElemDot: document.getElementById('player-elem-dot'),
        playerActiveName: document.getElementById('player-active-name'),
        playerActiveRole: document.getElementById('player-active-role'),
        regenIndicator: document.getElementById('regen-indicator'),
        regenTimerText: document.getElementById('regen-timer-text'),
        playerHpFrame: document.querySelector('.player-hp-frame'),
        playerHpTrail: document.getElementById('player-hp-trail'),
        playerHpFill: document.getElementById('player-hp-fill'),
        playerShieldFill: document.getElementById('player-shield-fill'),
        playerHpText: document.getElementById('player-hp-text'),
        playerShieldText: document.getElementById('player-shield-text'),

        btnDash: document.getElementById('hud-skill-dash'),
        cdMaskDash: document.getElementById('cd-mask-dash'),
        cdNumDash: document.getElementById('cd-num-dash'),
        btnBasic: document.getElementById('hud-skill-basic'),
        symBasic: document.getElementById('sym-basic'),
        comboDots: document.getElementById('combo-dots'),
        btnE: document.getElementById('hud-skill-e'),
        cdMaskE: document.getElementById('cd-mask-e'),
        symE: document.getElementById('sym-e'),
        cdNumE: document.getElementById('cd-num-e'),
        nameE: document.getElementById('name-e'),
        btnQ: document.getElementById('hud-skill-q'),
        cdMaskQ: document.getElementById('cd-mask-q'),
        symQ: document.getElementById('sym-q'),
        cdNumQ: document.getElementById('cd-num-q'),
        nameQ: document.getElementById('name-q'),

        ultBanner: document.getElementById('ultimate-banner'),
        ultCasterTag: document.getElementById('ult-caster-tag'),
        ultTitle: document.getElementById('ult-title'),
        skyVignette: document.getElementById('sky-vignette'),
      };

      this._bindSkillClicks();
    }

    _bindSkillClicks() {
      const clickAndBlur = (btn, fn) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
          btn.blur();
          fn();
        });
      };
      clickAndBlur(this.els.btnDash, () => this.input.queueDash());
      clickAndBlur(this.els.btnBasic, () => this.input.queueBasic());
      clickAndBlur(this.els.btnE, () => this.input.queueSkillE());
      clickAndBlur(this.els.btnQ, () => this.input.queueSkillQ());
    }

    /**
     * Dựng 4 ô chuyển đổi nhân vật (Phím 1-4) kèm vòng tròn SVG 1s Switch Cooldown
     */
    setupMatch(playerTeam, difficultyKey) {
      this._lastActiveSlot = -1;
      const diffInfo = Game.Config.DIFFICULTY_INFO[difficultyKey] || Game.Config.DIFFICULTY_INFO.medium;
      if (this.els.botDiffTag) this.els.botDiffTag.textContent = 'AI ' + diffInfo.label;

      const roleLabels = ['DPS', 'Tank', 'Buff', 'Heal'];
      const circ = this.ringCircumference.toFixed(1);
      this.els.partyDock.innerHTML = '';
      this.partySlots = [];

      for (let i = 0; i < 4; i++) {
        const cfg = playerTeam.roster[i];
        const elem = Game.Config.ELEMENTS[cfg.element] || Game.Config.ELEMENTS.fire;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'party-slot' + (i === 0 ? ' active' : '');
        btn.style.setProperty('--slot-color', elem.colorHex);
        btn.innerHTML = `
          <span class="party-key">${i + 1}</span>
          <span class="party-icon">${elem.icon}</span>
          <span class="party-role">${roleLabels[i]}</span>
          <span class="party-sub">${cfg.shortLabel}</span>
          <svg class="switch-cd-svg" viewBox="0 0 72 82" aria-hidden="true">
            <rect class="switch-cd-bg" x="0" y="0" width="72" height="82" rx="11"></rect>
            <circle class="switch-cd-ring" cx="36" cy="41" r="24" transform="rotate(-90 36 41)" stroke-dasharray="${circ}" stroke-dashoffset="0"></circle>
            <text class="switch-cd-label" x="36" y="41"></text>
          </svg>
        `;
        btn.addEventListener('click', () => {
          btn.blur();
          this.input.queueSwitch(i);
        });
        this.els.partyDock.appendChild(btn);
        this.partySlots.push({
          btn,
          ring: btn.querySelector('.switch-cd-ring'),
          label: btn.querySelector('.switch-cd-label'),
        });
      }
    }

    showUltimateBanner(team, charCfg) {
      if (!this.els.ultBanner) return;
      const who = team.isBot ? 'ĐỐI THỦ AI' : 'BẠN THI TRIỂN';
      this.els.ultCasterTag.textContent = who + ' · ' + charCfg.title;
      this.els.ultTitle.textContent = charCfg.skillQ.name;

      // Reset animation sạch sẽ
      this.els.ultBanner.classList.remove('hidden');
      this.els.ultBanner.style.animation = 'none';
      void this.els.ultBanner.offsetWidth;
      this.els.ultBanner.style.animation = '';

      if (this.els.skyVignette) {
        this.els.skyVignette.classList.add('ult-flash');
      }

      clearTimeout(this._ultBannerTimeout);
      this._ultBannerTimeout = setTimeout(() => {
        this.els.ultBanner.classList.add('hidden');
        if (this.els.skyVignette) this.els.skyVignette.classList.remove('ult-flash');
      }, 2250);
    }

    _updateHpBar(team, fillEl, trailEl, shieldFillEl, hpTextEl, shieldTextEl, elemDotEl, nameEl, roleEl) {
      const hpPct = (team.hp / team.maxHp) * 100;
      const hasShield = team.shield > 0 && team.shieldTimer > 0;
      const shieldPct = hasShield ? Math.min(100, (team.shield / team.maxHp) * 100) : 0;
      fillEl.style.width = hpPct.toFixed(2) + '%';
      trailEl.style.width = hpPct.toFixed(2) + '%';
      shieldFillEl.style.width = shieldPct.toFixed(2) + '%';
      shieldFillEl.classList.toggle('empty', !hasShield);
      hpTextEl.textContent = formatNumber(team.hp) + ' / ' + formatNumber(team.maxHp);

      if (hasShield) {
        shieldTextEl.textContent = '+' + formatNumber(team.shield) + ' Khiên';
        shieldTextEl.classList.remove('hidden');
      } else {
        shieldTextEl.classList.add('hidden');
      }

      const cfg = team.getActiveConfig();
      const elem = Game.Config.ELEMENTS[cfg.element] || Game.Config.ELEMENTS.fire;
      const roleMap = { dps: 'DPS', tank: 'Tank', buff: 'Buff', heal: 'Heal' };
      elemDotEl.style.backgroundColor = elem.colorHex;
      elemDotEl.style.color = elem.colorHex;
      nameEl.textContent = cfg.title;
      roleEl.textContent = roleMap[cfg.role] || cfg.role;
    }

    _updateSkillOrb(btn, maskEl, numEl, remain, maxCd, colorHex) {
      const ratio = maxCd > 0 ? Math.min(1, Math.max(0, remain / maxCd)) : 0;
      if (remain > 0.02) {
        btn.classList.remove('ready');
        btn.classList.add('on-cd');
        maskEl.style.clipPath = `inset(${((1 - ratio) * 100).toFixed(1)}% 0 0 0)`;
        numEl.textContent = remain >= 10 ? Math.ceil(remain) : remain.toFixed(1);
      } else {
        btn.classList.add('ready');
        btn.classList.remove('on-cd');
        maskEl.style.clipPath = 'inset(100% 0 0 0)';
        numEl.textContent = '';
      }
      if (colorHex) btn.style.setProperty('--skill-glow', colorHex);
    }

    _renderStatusTray(trayEl, badges) {
      if (!trayEl) return;
      if (!badges.length) {
        if (trayEl.childElementCount > 0) trayEl.innerHTML = '';
        return;
      }
      let html = '';
      for (let i = 0; i < badges.length; i++) {
        const b = badges[i];
        html += `<span class="status-pill${b.debuff ? ' debuff' : ''}" style="--st-color:${b.color}">` +
          `<span>${b.icon} ${b.label}</span>` +
          `<span class="st-time">${b.time.toFixed(1)}s</span>` +
          `</span>`;
      }
      trayEl.innerHTML = html;
    }

    update(dt, engine) {
      if (!engine || !engine.playerTeam || !engine.botTeam) return;
      const p = engine.playerTeam;
      const b = engine.botTeam;
      const C = Game.Config.CONSTANTS;

      this.els.matchTimer.textContent = formatTime(engine.matchTime);

      // Thanh HP + Khiên của Player & Bot
      this._updateHpBar(
        p,
        this.els.playerHpFill,
        this.els.playerHpTrail,
        this.els.playerShieldFill,
        this.els.playerHpText,
        this.els.playerShieldText,
        this.els.playerElemDot,
        this.els.playerActiveName,
        this.els.playerActiveRole
      );
      this._updateHpBar(
        b,
        this.els.botHpFill,
        this.els.botHpTrail,
        this.els.botShieldFill,
        this.els.botHpText,
        this.els.botShieldText,
        this.els.botElemDot,
        this.els.botActiveName,
        this.els.botActiveRole
      );

      // Nhấp nháy thanh máu khi nội tại hồi máu kích hoạt
      if (p.justRegened && this.els.playerHpFrame) {
        this.els.playerHpFrame.classList.remove('regen-pulse');
        void this.els.playerHpFrame.offsetWidth;
        this.els.playerHpFrame.classList.add('regen-pulse');
      }

      // Bộ đếm Nội tại hồi máu
      const boostedRegen = p.buffs.boostedRegenTimer > 0;
      this.els.regenIndicator.classList.toggle('boosted', boostedRegen);
      this.els.regenTimerText.textContent =
        (boostedRegen ? 'Hồi cường hóa (15%): ' : 'Hồi nội tại (10%): ') +
        Math.max(0, p.regenTimer).toFixed(1) + 's';

      // 4 Ô nhân vật & vòng tròn 1s Switch Cooldown
      const swRatio = Math.min(1, p.switchCooldown / C.SWITCH_COOLDOWN);
      const swOffset = this.ringCircumference * (1 - swRatio);
      for (let i = 0; i < this.partySlots.length; i++) {
        const slotUI = this.partySlots[i];
        const isActive = i === p.activeSlot;
        slotUI.btn.classList.toggle('active', isActive);
        const showCd = !isActive && p.switchCooldown > 0.02;
        slotUI.btn.classList.toggle('on-switch-cd', showCd);
        if (showCd) {
          slotUI.ring.style.strokeDashoffset = swOffset.toFixed(1);
          slotUI.label.textContent = p.switchCooldown.toFixed(1);
        }
      }

      // Cập nhật thông tin chiêu E / Q khi đổi nhân vật
      const activeCfg = p.getActiveConfig();
      const activeElem = Game.Config.ELEMENTS[activeCfg.element] || Game.Config.ELEMENTS.fire;
      if (this._lastActiveSlot !== p.activeSlot) {
        this._lastActiveSlot = p.activeSlot;
        const wepIcons = {
          sword: '⚔',
          greatsword: '⚔',
          spear: '🔱',
          dual_blades: '🗡',
          wood_staff: '🏹',
          hammer: '🔨',
          tome: '📖',
        };
        if (this.els.symBasic) {
          this.els.symBasic.textContent = wepIcons[activeCfg.weaponType] || '⚔';
        }
        this.els.symE.textContent = activeCfg.skillE.symbol;
        this.els.nameE.textContent = activeCfg.skillE.shortName;
        this.els.symQ.textContent = activeCfg.skillQ.symbol;
        this.els.nameQ.textContent = activeCfg.skillQ.shortName;
        // Cập nhật số chấm combo (3 hoặc 4 chấm)
        this.els.comboDots.innerHTML = '<i></i>'.repeat(activeCfg.comboLength);
      }

      // Chấm combo đánh thường
      const dots = this.els.comboDots.children;
      for (let i = 0; i < dots.length; i++) {
        dots[i].classList.toggle('lit', i < p.comboIndex);
      }

      // Vòng hồi chiêu Dash, E, Q
      const cds = p.getActiveCooldowns();
      this._updateSkillOrb(this.els.btnDash, this.els.cdMaskDash, this.els.cdNumDash, p.dashCooldown, C.DASH_COOLDOWN, '#5ae8d8');
      this._updateSkillOrb(this.els.btnE, this.els.cdMaskE, this.els.cdNumE, cds.e, activeCfg.skillE.cooldown, activeElem.colorHex);
      this._updateSkillOrb(this.els.btnQ, this.els.cdMaskQ, this.els.cdNumQ, cds.q, activeCfg.skillQ.cooldown, activeElem.colorHex);

      // Thanh Buff / Debuff (cập nhật mượt ~12 lần/giây)
      this._statusTimer += dt;
      if (this._statusTimer >= 0.08) {
        this._statusTimer = 0;
        this._renderStatusTray(this.els.playerStatusTray, p.getStatusBadges());
        this._renderStatusTray(this.els.botStatusTray, b.getStatusBadges());
      }
    }
  }

  /**
   * ============================================================================
   * 4. GAME APPLICATION (Three.js Viewport, Menu, Loadout 3D Preview & Loop)
   * ============================================================================
   */
  class GameApp {
    constructor() {
      this.mode = 'menu'; // 'menu' | 'loadout' | 'combat'
      this.difficulty = 'medium';
      this.pvpMode = false;
      this.pvpLocalReady = false;
      this.pvpRemoteReady = false;
      this.pvpRemoteLoadout = null;
      this.remoteInputController = new NetworkInputController();
      this.loadout = {
        dpsElement: 'fire',
        buffBranch: 'buff_atk',
      };
      this.selectedLoadoutSlot = 0;
      this.elapsed = 0;
      this.lastFrameTime = performance.now();

      this._initThree();
      this.arena = Game.Models.createArena(this.scene);
      this.vfx = new Game.VFX.VFXManager(this.scene, document.getElementById('floating-text-layer'));
      this.inputController = new PlayerInputController(this.canvas);
      this.hud = new HUDController(this.inputController);
      this.engine = new CombatEngine(this.scene, this.arena, this.vfx, {
        onUltimateBanner: (team, cfg) => this.hud.showUltimateBanner(team, cfg),
        onMatchEnd: (res) => this._showResultModal(res),
        onHostSync: (payload) => {
          if (this.net && this.net.isActive()) this.net.send(payload);
        },
        onGuestInput: (frame) => {
          if (this.net && this.net.isActive()) this.net.send({ type: 'INPUT', frame });
        },
      });

      this._initPvPNetwork();

      this.previewRig = null;
      this.menuFighters = [];
      this._camPos = new THREE.Vector3(0, 14, 24);
      this._camLook = new THREE.Vector3(0, 2, 0);
      this._camTargetPos = new THREE.Vector3(0, 14, 24);
      this._camTargetLook = new THREE.Vector3(0, 2, 0);

      this._initMenuShowcase();
      this._initUI();
      this._rebuildLoadoutPreview();
      this._animate = this._animate.bind(this);
      requestAnimationFrame(this._animate);
    }

    _initThree() {
      this.canvas = document.getElementById('game-canvas');
      this.scene = new THREE.Scene();

      this.camera = new THREE.PerspectiveCamera(
        52,
        global.innerWidth / Math.max(1, global.innerHeight),
        0.1,
        320
      );
      this.camera.position.set(0, 13, 25);

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(global.innerWidth, global.innerHeight);
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if (typeof THREE.sRGBEncoding !== 'undefined') {
        this.renderer.outputEncoding = THREE.sRGBEncoding;
      }
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;

      global.addEventListener('resize', () => {
        const w = global.innerWidth;
        const h = Math.max(1, global.innerHeight);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
      });
    }

    /**
     * Dựng 2 võ sĩ đối mặt trên lôi đài làm nền 3D sống động cho Main Menu
     */
    _initMenuShowcase() {
      const f1 = Game.Models.createCharacterModel(Game.Config.DPS_VARIANTS.fire, false);
      f1.root.position.set(-4.2, 0, 2.2);
      f1.root.rotation.y = Math.PI * 0.68;
      this.scene.add(f1.root);

      const f2 = Game.Models.createCharacterModel(Game.Config.DPS_VARIANTS.lightning, true);
      f2.root.position.set(4.2, 0, -2.2);
      f2.root.rotation.y = -Math.PI * 0.32;
      this.scene.add(f2.root);

      this.menuFighters = [f1, f2];
    }

    _setMenuShowcaseVisible(visible) {
      for (let i = 0; i < this.menuFighters.length; i++) {
        this.menuFighters[i].root.visible = visible;
      }
    }

    _rebuildLoadoutPreview() {
      if (this.previewRig) {
        if (typeof this.previewRig.dispose === 'function') {
          this.previewRig.dispose();
        } else if (this.previewRig.root && this.previewRig.root.parent) {
          this.previewRig.root.parent.remove(this.previewRig.root);
        }
        this.previewRig = null;
      }
      const roster = Game.Config.buildTeamRoster(this.loadout.dpsElement, this.loadout.buffBranch);
      const cfg = roster[this.selectedLoadoutSlot];
      this.previewRig = Game.Models.createCharacterModel(cfg, false);
      // Đặt nhân vật ở nửa phải khung hình để ngắm cận cảnh sắc nét không bị bảng Loadout che khuất
      this.previewRig.root.position.set(1.65, 0, 0);
      this.previewRig.root.visible = this.mode === 'loadout';
      this.scene.add(this.previewRig.root);

      const roleTagMap = { dps: 'DPS Chủ Lực', tank: 'Tanker', buff: 'Buff Hỗ Trợ', heal: 'Heal Thánh Dược' };
      document.getElementById('preview-role-tag').textContent =
        (roleTagMap[cfg.role] || cfg.role) + ' · ' + cfg.shortLabel;
      document.getElementById('preview-char-name').textContent = cfg.title;
      document.getElementById('preview-weapon-name').textContent = 'Vũ khí: ' + cfg.weaponName;
      this._renderLoadoutSkillDetails(cfg);
    }

    _renderLoadoutSkillDetails(cfg) {
      const box = document.getElementById('loadout-skill-detail');
      if (!box) return;
      box.innerHTML = `
        <div class="skill-row">
          <div class="skill-key-pill">LMB</div>
          <div>
            <div class="skill-row-head">
              <span class="skill-row-title">Đánh Thường — ${cfg.weaponName}</span>
              <span class="skill-row-cd">Combo ${cfg.comboLength} đòn · ATK ${cfg.baseAtk}</span>
            </div>
            <p class="skill-row-desc">${cfg.isRanged
              ? 'Phóng tia linh lực tự khóa mục tiêu từ xa theo chuỗi đòn liên hoàn.'
              : 'Chuỗi đòn cận chiến tự xoay hướng bám mục tiêu kèm đòn kết liễu mạnh.'}</p>
          </div>
        </div>
        <div class="skill-row">
          <div class="skill-key-pill">E</div>
          <div>
            <div class="skill-row-head">
              <span class="skill-row-title">${cfg.skillE.symbol} ${cfg.skillE.name}</span>
              <span class="skill-row-cd">Hồi chiêu ${cfg.skillE.cooldown}s</span>
            </div>
            <p class="skill-row-desc">${cfg.skillE.desc}</p>
          </div>
        </div>
        <div class="skill-row">
          <div class="skill-key-pill">Q</div>
          <div>
            <div class="skill-row-head">
              <span class="skill-row-title">${cfg.skillQ.symbol} ${cfg.skillQ.name}</span>
              <span class="skill-row-cd">Hồi chiêu ${cfg.skillQ.cooldown}s</span>
            </div>
            <p class="skill-row-desc">${cfg.skillQ.desc}</p>
          </div>
        </div>
      `;
    }

    _renderLoadoutOptions() {
      // Render 5 hệ DPS
      const dpsGrid = document.getElementById('dps-element-grid');
      dpsGrid.innerHTML = '';
      Object.keys(Game.Config.DPS_VARIANTS).forEach((key) => {
        const v = Game.Config.DPS_VARIANTS[key];
        const elem = Game.Config.ELEMENTS[v.element];
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'option-card' + (this.loadout.dpsElement === key ? ' selected' : '');
        card.style.setProperty('--opt-color', elem.colorHex);
        card.innerHTML = `
          <span class="opt-emblem">${elem.icon}</span>
          <span class="opt-name">Hệ ${elem.name}</span>
          <span class="opt-sub">${v.weaponName.split(' ').slice(-2).join(' ')}</span>
        `;
        card.addEventListener('click', () => {
          Game.Audio.playUiClick();
          this.loadout.dpsElement = key;
          document.getElementById('tab-val-0').textContent = v.shortLabel;
          this._renderLoadoutOptions();
          this._rebuildLoadoutPreview();
        });
        dpsGrid.appendChild(card);
      });

      // Render 2 nhánh Buff
      const buffGrid = document.getElementById('buff-branch-grid');
      buffGrid.innerHTML = '';
      Object.keys(Game.Config.BUFF_VARIANTS).forEach((key) => {
        const v = Game.Config.BUFF_VARIANTS[key];
        const elem = Game.Config.ELEMENTS[v.element];
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'option-card' + (this.loadout.buffBranch === key ? ' selected' : '');
        card.style.setProperty('--opt-color', elem.colorHex);
        card.innerHTML = `
          <span class="opt-emblem">${elem.icon}</span>
          <span class="opt-name">${v.shortLabel}</span>
          <span class="opt-sub">${key === 'buff_atk' ? '+35% Tốc đánh & Trận +45% ATK' : 'Hồi nội tại 2s/15% & 4 Cầu Nước 5%'}</span>
        `;
        card.addEventListener('click', () => {
          Game.Audio.playUiClick();
          this.loadout.buffBranch = key;
          document.getElementById('tab-val-2').textContent = v.shortLabel;
          this._renderLoadoutOptions();
          this._rebuildLoadoutPreview();
        });
        buffGrid.appendChild(card);
      });
    }

    _switchScreen(targetMode) {
      this.mode = targetMode;
      document.getElementById('screen-menu').classList.toggle('active', targetMode === 'menu');
      document.getElementById('screen-loadout').classList.toggle('active', targetMode === 'loadout');
      document.getElementById('screen-hud').classList.toggle('active', targetMode === 'combat');

      document.getElementById('btn-help-toggle').classList.toggle('hidden', targetMode !== 'combat');
      document.getElementById('btn-pause-toggle').classList.toggle('hidden', targetMode !== 'combat');
      document.getElementById('help-popover').classList.add('hidden');
      document.getElementById('modal-pause').classList.add('hidden');
      document.getElementById('modal-result').classList.add('hidden');

      this._setMenuShowcaseVisible(targetMode === 'menu');
      if (this.previewRig) this.previewRig.root.visible = targetMode === 'loadout';

      this.inputController.enabled = targetMode === 'combat';
      if (targetMode !== 'combat') {
        this.inputController.reset();
      } else if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    }

    _initPvPNetwork() {
      if (!Game.Network) {
        this.net = null;
        return;
      }
      this.net = new Game.Network.PvPNetworkManager({
        onStatus: (msg) => this._setPvPStatus(msg, ''),
        onError: (msg) => this._setPvPStatus(msg, 'error'),
        onRoomCreated: ({ roomId }) => {
          document.getElementById('pvp-room-id').textContent = roomId;
          document.getElementById('pvp-host-room-area').classList.remove('hidden');
        },
        onConnected: ({ role, roomId }) => {
          this.pvpMode = true;
          this.pvpLocalReady = false;
          this.pvpRemoteReady = false;
          this.pvpRemoteLoadout = null;
          this._setPvPStatus('Đã kết nối phòng ' + roomId + '! Chuyển sang chọn đội hình...', 'ok');
          document.getElementById('modal-pvp').classList.add('hidden');
          this._enterLoadoutScreen();
        },
        onPing: (ms) => {
          if (this.pvpMode && this.mode === 'combat' && this.hud && this.hud.els.botDiffTag) {
            this.hud.els.botDiffTag.textContent = 'PvP · ' + this.net.roomId + ' (' + ms + 'ms)';
          }
        },
        onMessage: (msg) => this._handlePvPMessage(msg),
        onDisconnected: (reason) => {
          const wasPvP = this.pvpMode;
          this.pvpMode = false;
          this.pvpLocalReady = false;
          this.pvpRemoteReady = false;
          if (wasPvP) {
            this.engine.cleanup();
            this._switchScreen('menu');
            document.getElementById('modal-pvp').classList.remove('hidden');
            this._setPvPStatus(reason || 'Đối thủ đã rời phòng.', 'error');
          }
        },
      });
    }

    _setPvPStatus(text, kind) {
      const el = document.getElementById('pvp-status-msg');
      if (!el) return;
      el.textContent = text;
      el.classList.remove('error', 'ok');
      if (kind) el.classList.add(kind);
    }

    _enterLoadoutScreen() {
      this._renderLoadoutOptions();
      this._switchScreen('loadout');
      this._rebuildLoadoutPreview();
      const summary = document.getElementById('loadout-diff-summary');
      const readyEl = document.getElementById('pvp-ready-status');
      const startBtn = document.getElementById('btn-start-match');
      if (this.pvpMode && this.net && this.net.isActive()) {
        const roleLabel = this.net.isHost() ? 'Chủ phòng' : 'Khách';
        summary.textContent = 'PvP Online · Phòng ' + this.net.roomId + ' (' + roleLabel + ')';
        readyEl.classList.remove('hidden');
        this._updatePvPReadyUI();
      } else {
        const info = Game.Config.DIFFICULTY_INFO[this.difficulty];
        summary.textContent = 'Chế độ PvE — Độ khó: ' + (info ? info.label : 'Trung Bình');
        readyEl.classList.add('hidden');
        startBtn.textContent = 'Vào Trận';
        startBtn.disabled = false;
      }
    }

    _updatePvPReadyUI() {
      const readyEl = document.getElementById('pvp-ready-status');
      const startBtn = document.getElementById('btn-start-match');
      if (!readyEl || !startBtn) return;
      if (this.pvpLocalReady && !this.pvpRemoteReady) {
        readyEl.textContent = 'Bạn đã sẵn sàng — Đang chờ đối thủ bấm Sẵn Sàng...';
        startBtn.textContent = 'Đang chờ đối thủ...';
        startBtn.disabled = true;
      } else if (!this.pvpLocalReady && this.pvpRemoteReady) {
        readyEl.textContent = 'Đối thủ đã sẵn sàng! Hãy bấm Vào Trận ngay.';
        startBtn.textContent = 'Sẵn Sàng & Vào Trận';
        startBtn.disabled = false;
      } else if (!this.pvpLocalReady && !this.pvpRemoteReady) {
        readyEl.textContent = 'Đã kết nối PvP! Chọn đội hình rồi bấm Sẵn Sàng.';
        startBtn.textContent = 'Sẵn Sàng';
        startBtn.disabled = false;
      }
    }

    _handlePvPMessage(msg) {
      if (msg.type === 'LOADOUT_READY') {
        this.pvpRemoteReady = true;
        this.pvpRemoteLoadout = msg.loadout;
        this._updatePvPReadyUI();
        if (this.net.isHost() && this.pvpLocalReady && this.pvpRemoteReady) {
          const payload = {
            type: 'MATCH_START',
            hostLoadout: Object.assign({}, this.loadout),
            guestLoadout: Object.assign({}, this.pvpRemoteLoadout),
          };
          this.net.send(payload);
          this._startPvPMatch(payload.hostLoadout, payload.guestLoadout);
        }
      } else if (msg.type === 'MATCH_START') {
        this._startPvPMatch(msg.hostLoadout, msg.guestLoadout);
      } else if (msg.type === 'INPUT' && this.net.isHost()) {
        this.remoteInputController.pushRemoteFrame(msg.frame);
      } else if (msg.type === 'STATE_SYNC' && this.net.isGuest()) {
        this.engine.applyHostStateSync(msg);
      } else if (msg.type === 'ACTION_EVENT' && this.net.isGuest()) {
        this.engine.replayHostActionEvent(msg.event);
      } else if (msg.type === 'REMATCH_REQ') {
        this.pvpLocalReady = false;
        this.pvpRemoteReady = false;
        this.engine.cleanup();
        this._enterLoadoutScreen();
      }
    }

    _startPvPMatch(hostLoadout, guestLoadout) {
      const isHost = this.net && this.net.isHost();
      const myLoadout = isHost ? hostLoadout : guestLoadout;
      const enemyLoadout = isHost ? guestLoadout : hostLoadout;
      this.pvpLocalReady = false;
      this.pvpRemoteReady = false;
      this._switchScreen('combat');
      this.engine.startMatch(myLoadout, enemyLoadout, this.difficulty, this.inputController, {
        role: isHost ? 'host' : 'guest',
        remoteController: this.remoteInputController,
        onActionEvent: isHost
          ? (ev) => {
              if (this.net && this.net.isActive()) this.net.send({ type: 'ACTION_EVENT', event: ev });
            }
          : null,
      });
      this.hud.setupMatch(this.engine.playerTeam, this.difficulty);
      if (this.hud && this.hud.els.botDiffTag && this.net) {
        this.hud.els.botDiffTag.textContent = 'PvP · Phòng ' + this.net.roomId;
      }
    }

    _startBattle() {
      if (this.pvpMode && this.net && this.net.isActive()) {
        this.pvpLocalReady = true;
        this.net.send({ type: 'LOADOUT_READY', loadout: Object.assign({}, this.loadout) });
        this._updatePvPReadyUI();
        if (this.net.isHost() && this.pvpLocalReady && this.pvpRemoteReady) {
          const payload = {
            type: 'MATCH_START',
            hostLoadout: Object.assign({}, this.loadout),
            guestLoadout: Object.assign({}, this.pvpRemoteLoadout),
          };
          this.net.send(payload);
          this._startPvPMatch(payload.hostLoadout, payload.guestLoadout);
        }
        return;
      }
      const botLoadout = Game.AI.pickBotLoadout(this.loadout.dpsElement, this.loadout.buffBranch);
      this._switchScreen('combat');
      this.engine.startMatch(this.loadout, botLoadout, this.difficulty, this.inputController);
      this.hud.setupMatch(this.engine.playerTeam, this.difficulty);
    }

    _togglePause(forceState) {
      if (this.mode !== 'combat' || this.engine.ended) return;
      const next = typeof forceState === 'boolean' ? forceState : !this.engine.paused;
      this.engine.paused = next;
      this.inputController.enabled = !next;
      if (next) {
        this.inputController.reset();
      } else if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      document.getElementById('modal-pause').classList.toggle('hidden', !next);
    }

    _showResultModal(res) {
      this.inputController.enabled = false;
      this.inputController.reset();
      document.getElementById('result-emblem').textContent = res.victory ? '✦' : '❖';
      document.getElementById('result-title').textContent = res.victory ? 'Chiến Thắng' : 'Thất Bại';
      document.getElementById('result-subtitle').textContent = res.victory
        ? 'Ngươi đã áp đảo đối thủ và xưng tôn trên Cửu Thiên Lôi Đài!'
        : 'Linh lực đã cạn kiệt — hãy điều chỉnh đội hình và tái chiến!';
      document.getElementById('stat-duration').textContent = formatTime(res.duration);
      document.getElementById('stat-dmg-dealt').textContent = formatNumber(res.stats.damageDealt);
      document.getElementById('stat-healed').textContent = formatNumber(res.stats.totalHealed);
      document.getElementById('stat-switches').textContent = String(res.stats.switchCount);
      document.getElementById('modal-result').classList.remove('hidden');
    }

    _initUI() {
      // Mở khóa Web Audio ở tương tác đầu tiên
      const unlockOnce = () => {
        Game.Audio.unlock();
        global.removeEventListener('pointerdown', unlockOnce);
        global.removeEventListener('keydown', unlockOnce);
      };
      global.addEventListener('pointerdown', unlockOnce);
      global.addEventListener('keydown', unlockOnce);

      // Nút bật/tắt âm thanh
      const btnAudio = document.getElementById('btn-audio-toggle');
      const toggleAudioUI = () => {
        const muted = Game.Audio.toggleMute();
        btnAudio.querySelector('.icon-sound-on').classList.toggle('hidden', muted);
        btnAudio.querySelector('.icon-sound-off').classList.toggle('hidden', !muted);
        document.getElementById('audio-label').textContent = muted ? 'Tắt tiếng' : 'Âm thanh';
      };
      btnAudio.addEventListener('click', () => {
        btnAudio.blur();
        toggleAudioUI();
      });

      // Nút Phím tắt & Tạm dừng
      const btnHelp = document.getElementById('btn-help-toggle');
      btnHelp.addEventListener('click', () => {
        btnHelp.blur();
        Game.Audio.playUiClick();
        document.getElementById('help-popover').classList.toggle('hidden');
      });
      const btnPause = document.getElementById('btn-pause-toggle');
      btnPause.addEventListener('click', () => {
        btnPause.blur();
        Game.Audio.playUiClick();
        this._togglePause();
      });

      // Phím tắt toàn cục (M: âm thanh, H: hướng dẫn, Esc: tạm dừng / đóng modal)
      global.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        if (e.code === 'KeyM') {
          toggleAudioUI();
        } else if (e.code === 'KeyH' && this.mode === 'combat') {
          document.getElementById('help-popover').classList.toggle('hidden');
        } else if (e.code === 'Escape') {
          const pvpModal = document.getElementById('modal-pvp');
          if (!pvpModal.classList.contains('hidden')) {
            pvpModal.classList.add('hidden');
          } else if (this.mode === 'combat' && !this.engine.ended) {
            this._togglePause();
          }
        }
      });

      // Menu chính: Chọn độ khó AI PvE
      document.getElementById('btn-pve-expand').addEventListener('click', () => {
        Game.Audio.playUiClick();
        document.getElementById('difficulty-drawer').classList.toggle('hidden');
      });

      const diffBtns = document.querySelectorAll('.diff-btn');
      diffBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          Game.Audio.playUiClick();
          this.difficulty = btn.getAttribute('data-difficulty') || 'medium';
          diffBtns.forEach((b) => b.classList.toggle('selected', b === btn));
          const info = Game.Config.DIFFICULTY_INFO[this.difficulty];
          document.getElementById('loadout-diff-summary').textContent =
            'Chế độ PvE — Độ khó: ' + (info ? info.label : 'Trung Bình');
        });
      });

      document.getElementById('btn-goto-loadout').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.pvpMode && this.net) this.net.disconnect(true);
        this.pvpMode = false;
        this._enterLoadoutScreen();
      });

      // Modal Phòng Đấu PvP Online (Tạo phòng / Vào phòng bằng ID)
      document.getElementById('btn-pvp-info').addEventListener('click', () => {
        Game.Audio.playUiClick();
        document.getElementById('modal-pvp').classList.remove('hidden');
      });
      document.getElementById('btn-close-pvp').addEventListener('click', () => {
        Game.Audio.playUiClick();
        document.getElementById('modal-pvp').classList.add('hidden');
        if (this.net && !this.net.isActive()) {
          this.net.disconnect(true);
          document.getElementById('pvp-host-room-area').classList.add('hidden');
        }
      });
      document.getElementById('btn-pvp-create').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.net) this.net.createRoom();
      });
      document.getElementById('btn-pvp-join').addEventListener('click', () => {
        Game.Audio.playUiClick();
        const inputEl = document.getElementById('pvp-join-input');
        if (this.net && inputEl) this.net.joinRoom(inputEl.value);
      });
      document.getElementById('pvp-join-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && this.net) {
          this.net.joinRoom(e.target.value);
        }
      });
      document.getElementById('btn-pvp-copy-id').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.net && this.net.roomId && navigator.clipboard) {
          navigator.clipboard.writeText(this.net.roomId).then(() => {
            this._setPvPStatus('Đã sao chép mã ID phòng: ' + this.net.roomId, 'ok');
          }).catch(() => {});
        }
      });
      document.getElementById('btn-pvp-copy-link').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.net && this.net.roomId && navigator.clipboard) {
          navigator.clipboard.writeText(this.net.getInviteUrl()).then(() => {
            this._setPvPStatus('Đã sao chép Link mời phòng ' + this.net.roomId + '!', 'ok');
          }).catch(() => {});
        }
      });

      // Tự động nhận diện link mời ?room=XXXXXX khi mở trang
      try {
        const params = new URLSearchParams(global.location.search);
        const inviteRoom = params.get('room');
        if (inviteRoom) {
          const clean = Game.Network ? Game.Network.sanitizeRoomId(inviteRoom) : inviteRoom.toUpperCase();
          if (clean.length >= 4) {
            document.getElementById('pvp-join-input').value = clean;
            document.getElementById('modal-pvp').classList.remove('hidden');
            this._setPvPStatus('Phát hiện lời mời vào phòng ' + clean + ' — Bấm "Vào Phòng" để kết nối!', 'ok');
          }
        }
      } catch {}

      // Màn hình Loadout: 4 Tab Vai trò
      document.getElementById('btn-back-menu').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.pvpMode && this.net) this.net.disconnect(true);
        this.pvpMode = false;
        this._switchScreen('menu');
      });

      const slotTabs = document.querySelectorAll('.slot-tab');
      slotTabs.forEach((tab) => {
        tab.addEventListener('click', () => {
          Game.Audio.playUiClick();
          const idx = Number(tab.getAttribute('data-slot')) || 0;
          this.selectedLoadoutSlot = idx;
          slotTabs.forEach((t, i) => t.classList.toggle('active', i === idx));
          for (let i = 0; i < 4; i++) {
            const panel = document.getElementById('config-slot-' + i);
            if (panel) panel.classList.toggle('active', i === idx);
          }
          this._rebuildLoadoutPreview();
        });
      });

      document.getElementById('btn-start-match').addEventListener('click', () => {
        Game.Audio.playUiClick();
        this._startBattle();
      });

      // Modal Tạm dừng
      document.getElementById('btn-resume').addEventListener('click', () => {
        Game.Audio.playUiClick();
        this._togglePause(false);
      });
      document.getElementById('btn-restart-match').addEventListener('click', () => {
        Game.Audio.playUiClick();
        this._startBattle();
      });
      document.getElementById('btn-pause-loadout').addEventListener('click', () => {
        Game.Audio.playUiClick();
        this.engine.cleanup();
        this._switchScreen('loadout');
        this._rebuildLoadoutPreview();
      });
      document.getElementById('btn-pause-menu').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.pvpMode && this.net) this.net.disconnect(true);
        this.pvpMode = false;
        this.engine.cleanup();
        this._switchScreen('menu');
      });

      // Modal Kết quả trận đấu
      document.getElementById('btn-rematch').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.pvpMode && this.net && this.net.isActive()) {
          this.net.send({ type: 'REMATCH_REQ' });
          this.pvpLocalReady = false;
          this.pvpRemoteReady = false;
          this.engine.cleanup();
          this._enterLoadoutScreen();
        } else {
          this._startBattle();
        }
      });
      document.getElementById('btn-result-loadout').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.pvpMode && this.net && this.net.isActive()) {
          this.net.send({ type: 'REMATCH_REQ' });
          this.pvpLocalReady = false;
          this.pvpRemoteReady = false;
        }
        this.engine.cleanup();
        this._enterLoadoutScreen();
      });
      document.getElementById('btn-result-menu').addEventListener('click', () => {
        Game.Audio.playUiClick();
        if (this.pvpMode && this.net) this.net.disconnect(true);
        this.pvpMode = false;
        this.engine.cleanup();
        this._switchScreen('menu');
      });

      this._renderLoadoutOptions();
    }

    /**
     * Điều khiển Camera 3D mượt mà cho cả 3 chế độ (Menu bay vòng, Loadout cận cảnh, Combat Lock-On)
     */
    _updateCamera(dt) {
      const targetPos = this._camTargetPos;
      const targetLook = this._camTargetLook;

      if (this.mode === 'menu') {
        const a = this.elapsed * 0.14;
        targetPos.set(Math.cos(a) * 23, 11.5 + Math.sin(this.elapsed * 0.3) * 1.2, Math.sin(a) * 23);
        targetLook.set(-2.5, 1.8, 0);
      } else if (this.mode === 'loadout') {
        // Cận cảnh nhân vật xoay trên lôi đài ở nửa phải màn hình
        targetPos.set(0.35, 1.52, 3.85);
        targetLook.set(0.75, 1.12, 0);
      } else if (this.mode === 'combat' && this.engine.playerTeam && this.engine.botTeam) {
        // Third-Person Lock-On Camera: bám sau lưng người chơi & tự khóa góc nhìn vào đối thủ
        const p = this.engine.playerTeam.pos;
        const b = this.engine.botTeam.pos;
        let dx = b.x - p.x;
        let dz = b.z - p.z;
        const dist = Math.max(0.1, Math.hypot(dx, dz));
        dx /= dist;
        dz /= dist;
        // Vector phải để đặt góc máy hơi lệch vai phải không che mục tiêu
        const rx = -dz;
        const rz = dx;

        const maxLift = Math.max(
          this.engine.playerTeam.domainLiftY || 0,
          this.engine.botTeam.domainLiftY || 0
        );
        const backDist = 9.4 + Math.min(2.6, dist * 0.11) + maxLift * 0.75;
        const camHeight = 5.4 + Math.min(1.6, dist * 0.06) + maxLift * 0.65;
        targetPos.set(
          p.x - dx * backDist + rx * 1.15,
          camHeight,
          p.z - dz * backDist + rz * 1.15
        );
        targetLook.set(
          p.x * 0.42 + b.x * 0.58,
          1.75 + maxLift * 0.55,
          p.z * 0.42 + b.z * 0.58
        );
      }

      const smooth = 1 - Math.exp(-dt * (this.mode === 'combat' ? 7.8 : 4.2));
      this._camPos.lerp(targetPos, smooth);
      this._camLook.lerp(targetLook, smooth);

      this.camera.position.copy(this._camPos);

      // Rung chấn toàn màn hình (Camera Shake khi Rồng Lôi, Tam Long Hỏa, Thiên Thạch giáng xuống)
      if (this.mode === 'combat' && this.engine.shakeIntensity > 0.005) {
        const s = this.engine.shakeIntensity * 0.65;
        this.camera.position.x += (Math.random() - 0.5) * s * 2;
        this.camera.position.y += (Math.random() - 0.5) * s * 1.6;
        this.camera.position.z += (Math.random() - 0.5) * s * 2;
      }

      this.camera.lookAt(this._camLook);
    }

    _animate(now) {
      requestAnimationFrame(this._animate);
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      if (!this.engine.paused) {
        this.elapsed += dt;
        this.arena.update(dt, this.elapsed);

        if (this.mode === 'menu') {
          for (let i = 0; i < this.menuFighters.length; i++) {
            this.menuFighters[i].update(dt, this.elapsed, { speedRatio: 0 });
          }
        } else if (this.mode === 'loadout' && this.previewRig) {
          this.previewRig.root.rotation.y += dt * 0.55;
          this.previewRig.update(dt, this.elapsed, {
            speedRatio: 0,
            hasShield: this.selectedLoadoutSlot === 1,
            hasWaterOrbs: this.selectedLoadoutSlot === 2 && this.loadout.buffBranch === 'buff_hp',
            hasAtkBuffGlow: this.selectedLoadoutSlot === 2 && this.loadout.buffBranch === 'buff_atk',
          });
        } else if (this.mode === 'combat') {
          this.engine.step(dt, this.elapsed);
          this.vfx.update(dt, this.camera);
          this.hud.update(dt, this.engine);
        }
      }

      this._updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
    }
  }

  Game.NetworkInputController = NetworkInputController;
  Game.PlayerInputController = PlayerInputController;
  Game.CombatEngine = CombatEngine;

  // Khởi tạo ứng dụng khi DOM & Three.js sẵn sàng (có tự động tải dự phòng từ unpkg / cdnjs nếu jsDelivr bị chặn)
  function bootGameApp() {
    if (Game.App) return;
    Game.App = new GameApp();
  }

  function loadThreeFallback(urls, index) {
    if (typeof THREE !== 'undefined') {
      bootGameApp();
      return;
    }
    if (index >= urls.length) {
      document.body.innerHTML =
        '<div style="color:#f0ece1;font-family:sans-serif;padding:40px;text-align:center">' +
        '<h2>Không thể tải thư viện Three.js</h2>' +
        '<p>Vui lòng kiểm tra kết nối mạng (CDN jsDelivr / unpkg / cdnjs) rồi tải lại trang.</p></div>';
      return;
    }
    const script = document.createElement('script');
    script.src = urls[index];
    script.async = false;
    script.onload = () => {
      if (typeof THREE !== 'undefined') bootGameApp();
      else loadThreeFallback(urls, index + 1);
    };
    script.onerror = () => loadThreeFallback(urls, index + 1);
    document.head.appendChild(script);
  }

  global.addEventListener('DOMContentLoaded', () => {
    if (typeof THREE !== 'undefined') {
      bootGameApp();
      return;
    }
    loadThreeFallback([
      'https://unpkg.com/three@0.149.0/build/three.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/three.js/r149/three.min.js',
    ], 0);
  });
})(window);
