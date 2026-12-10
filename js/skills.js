/**
 * js/skills.js
 * Quản lý Trạng thái Đội hình (TeamState — dùng chung thanh máu 10.000 HP, Khiên, Buff/Debuff,
 * Nội tại hồi máu, Switch Cooldown 1s) và Bộ Thực Thi Kỹ Năng (SkillExecutor) cho cả 4 vai trò.
 * Hoàn toàn tách biệt khỏi Input Controller để sẵn sàng mở rộng PvP Online (WebSocket / WebRTC).
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  /**
   * Trạng thái của 1 đội gồm 4 nhân vật (DPS, Tank, Buff, Heal) dùng chung thanh máu
   */
  class TeamState {
    constructor(options) {
      const C = Game.Config.CONSTANTS;
      this.id = options.id || 'player';
      this.isBot = !!options.isBot;
      this.dpsElement = options.dpsElement || 'fire';
      this.buffBranch = options.buffBranch || 'buff_atk';
      this.roster = Game.Config.buildTeamRoster(this.dpsElement, this.buffBranch);
      this.rigs = options.rigs || [];

      this.activeSlot = 0; // Mặc định ra sân là Slot 1 (DPS)
      this.maxHp = C.MAX_HP;
      this.hp = C.MAX_HP;

      // Khiên Nham duy trì ngay cả khi đổi nhân vật
      this.shield = 0;
      this.shieldMax = 0;
      this.shieldTimer = 0;

      // Hồi chiêu riêng cho từng nhân vật (vẫn giảm ngay cả khi không đứng sân)
      this.cooldowns = [
        { e: 0, q: 0 },
        { e: 0, q: 0 },
        { e: 0, q: 0 },
        { e: 0, q: 0 },
      ];

      this.switchCooldown = 0;
      this.dashCooldown = 0;
      this.dashTimer = 0;
      this.dashDir = typeof THREE !== 'undefined' ? new THREE.Vector3(0, 0, 1) : { x: 0, y: 0, z: 1 };

      this.attackCooldown = 0;
      this.comboIndex = 0;
      this.comboResetTimer = 0;

      // Nội tại hồi phục: mặc định mỗi 5s hồi 10% HP đã mất
      this.regenTimer = C.PASSIVE_REGEN_INTERVAL;
      this.justRegened = false;

      // Các Buff duy trì theo đội / nhân vật
      this.buffs = {
        fireBladeCharges: 0,
        fireBladeTimer: 0,
        lightningSpeedTimer: 0,
        buffAtkSpeedTimer: 0,
        atkCircle: null, // { pos, timer, duration, radius, colorInt }
        boostedRegenTimer: 0,
        waterOrbsTimer: 0,
        healPillarTimer: 0,
        healPillarTickAccum: 0,
        healPillarTicksLeft: 0,
        goldenFireAuraTimer: 0,
        whiteIceAuraTimer: 0,
        domainCastLockTimer: 0,
      };

      // Các Debuff / Khống chế đang chịu
      this.debuffs = {
        domainLockTimer: 0,
        petrifyTimer: 0,
        freezeTimer: 0,
        rootTimer: 0,
        poisonTimer: 0,
        poisonTickAccum: 0,
        poisonTicksLeft: 0,
        poisonDamagePerTick: 0,
        poisonSourceTeam: null,
        slowTimer: 0,
        atkSlowTimer: 0,
      };
      this.domainLiftY = 0;

      // Vị trí & hướng trên đấu trường
      const startZ = options.startZ || 0;
      const startX = options.startX || 0;
      this.pos = typeof THREE !== 'undefined'
        ? new THREE.Vector3(startX, 0, startZ)
        : { x: startX, y: 0, z: startZ, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.yaw = options.startYaw || 0;
      this.speedRatio = 0;

      // Thống kê cuối trận
      this.stats = {
        damageDealt: 0,
        totalHealed: 0,
        switchCount: 0,
      };

      // Tín hiệu cho AI phát hiện đối thủ vừa tung đại chiêu / buff mạnh
      this.lastUltimateTime = -99;
      this.syncRigVisibility();
    }

    getActiveConfig() {
      return this.roster[this.activeSlot];
    }

    getActiveRig() {
      return this.rigs[this.activeSlot] || null;
    }

    getActiveCooldowns() {
      return this.cooldowns[this.activeSlot];
    }

    isAlive() {
      return this.hp > 0;
    }

    isHardCC() {
      return (
        this.buffs.domainCastLockTimer > 0 ||
        this.debuffs.domainLockTimer > 0 ||
        this.debuffs.petrifyTimer > 0 ||
        this.debuffs.freezeTimer > 0
      );
    }

    isRooted() {
      return this.debuffs.rootTimer > 0;
    }

    isInsideAtkCircle() {
      const c = this.buffs.atkCircle;
      if (!c || c.timer <= 0) return false;
      const dx = this.pos.x - c.pos.x;
      const dz = this.pos.z - c.pos.z;
      return dx * dx + dz * dz <= c.radius * c.radius;
    }

    getEffectiveAtk(charConfig) {
      const cfg = charConfig || this.getActiveConfig();
      let atk = cfg.baseAtk;
      if (cfg.role === 'dps' && cfg.element === 'lightning' && this.buffs.lightningSpeedTimer > 0) {
        atk *= 1.20; // +20% ATK cân bằng từ Lôi E
      }
      if (this.isInsideAtkCircle()) {
        atk *= 1.45; // +45% ATK từ Buff ATK Q
      }
      return atk;
    }

    getMoveSpeedMultiplier() {
      let mult = 1.0;
      const active = this.getActiveConfig();
      if (active.role === 'dps' && active.element === 'lightning' && this.buffs.lightningSpeedTimer > 0) {
        mult += 0.22; // +22% tốc độ di chuyển cân bằng (Lôi E)
      }
      if (this.debuffs.slowTimer > 0) {
        mult *= 0.75; // -25% tốc độ di chuyển (Thủy E)
      }
      return mult;
    }

    getAttackSpeedMultiplier() {
      let mult = 1.0;
      const active = this.getActiveConfig();
      if (active.role === 'dps' && active.element === 'lightning' && this.buffs.lightningSpeedTimer > 0) {
        mult += 0.25; // +25% tốc độ ra đòn cân bằng (Lôi E)
      }
      if (active.role === 'dps' && this.buffs.buffAtkSpeedTimer > 0) {
        mult += 0.35; // +35% tốc độ ra đòn cho DPS (Buff ATK E)
      }
      if (this.debuffs.atkSlowTimer > 0) {
        mult *= 0.75; // -25% tốc độ đánh (Lôi E / Băng E)
      }
      return mult;
    }

    syncRigVisibility() {
      for (let i = 0; i < this.rigs.length; i++) {
        const rig = this.rigs[i];
        if (!rig) continue;
        const active = i === this.activeSlot;
        rig.root.visible = active;
        if (active) {
          rig.root.position.set(this.pos.x, 0, this.pos.z);
          rig.root.rotation.y = this.yaw;
        }
      }
    }

    /**
     * Tạo snapshot trạng thái hào quang để CharacterRig hiển thị đúng visual
     */
    getVisualState() {
      const active = this.getActiveConfig();
      return {
        speedRatio: this.speedRatio,
        isDashing: this.dashTimer > 0,
        hasShield: this.shield > 0 && this.shieldTimer > 0,
        hasWaterOrbs: this.buffs.waterOrbsTimer > 0,
        hasAtkBuffGlow: active.role === 'dps' && this.buffs.buffAtkSpeedTimer > 0,
        hasFireBlade:
          active.role === 'dps' &&
          active.element === 'fire' &&
          this.buffs.fireBladeCharges > 0 &&
          this.buffs.fireBladeTimer > 0,
        hasLightningSpeed:
          active.role === 'dps' &&
          active.element === 'lightning' &&
          this.buffs.lightningSpeedTimer > 0,
        hasHealPillar: active.role === 'heal' && this.buffs.healPillarTimer > 0,
        goldenFireAura: this.buffs.goldenFireAuraTimer > 0,
        whiteIceAura: this.buffs.whiteIceAuraTimer > 0,
        petrified: this.debuffs.petrifyTimer > 0,
        frozen: this.debuffs.freezeTimer > 0,
        rooted: this.debuffs.rootTimer > 0,
      };
    }

    /**
     * Xuất danh sách huy hiệu Buff / Debuff đang hoạt động cho HUD
     */
    getStatusBadges() {
      const badges = [];
      const active = this.getActiveConfig();

      if (this.shield > 0 && this.shieldTimer > 0) {
        badges.push({
          icon: '🛡',
          label: 'Khiên ' + Math.round(this.shield),
          time: this.shieldTimer,
          color: '#f5c851',
          debuff: false,
        });
      }
      if (this.buffs.fireBladeCharges > 0 && this.buffs.fireBladeTimer > 0) {
        badges.push({
          icon: '🔥',
          label: 'Kiếm Hỏa x' + this.buffs.fireBladeCharges,
          time: this.buffs.fireBladeTimer,
          color: '#ff5a24',
          debuff: false,
        });
      }
      if (this.buffs.lightningSpeedTimer > 0) {
        badges.push({
          icon: '⚡',
          label: 'Lôi Chấn +25% / +20% ATK',
          time: this.buffs.lightningSpeedTimer,
          color: '#9d6dff',
          debuff: false,
        });
      }
      if (this.buffs.buffAtkSpeedTimer > 0) {
        badges.push({
          icon: '🔥',
          label: active.role === 'dps' ? 'Tốc Đánh +35%' : 'Buff Tốc DPS',
          time: this.buffs.buffAtkSpeedTimer,
          color: '#ff4824',
          debuff: false,
        });
      }
      if (this.buffs.atkCircle && this.buffs.atkCircle.timer > 0) {
        const inside = this.isInsideAtkCircle();
        const elemHex = (Game.Config.ELEMENTS[this.dpsElement] || Game.Config.ELEMENTS.fire).colorHex;
        badges.push({
          icon: '☸',
          label: inside ? 'Trận ATK +45%' : 'Ngoài Trận ATK',
          time: this.buffs.atkCircle.timer,
          color: elemHex,
          debuff: false,
        });
      }
      if (this.buffs.boostedRegenTimer > 0) {
        badges.push({
          icon: '💚',
          label: 'Hồi 2s/15%',
          time: this.buffs.boostedRegenTimer,
          color: '#58e88d',
          debuff: false,
        });
      }
      if (this.buffs.waterOrbsTimer > 0) {
        badges.push({
          icon: '🫧',
          label: '4 Cầu Nước 5%',
          time: this.buffs.waterOrbsTimer,
          color: '#4be3d8',
          debuff: false,
        });
      }
      if (this.buffs.healPillarTimer > 0) {
        badges.push({
          icon: '✨',
          label: 'Thánh Quang',
          time: this.buffs.healPillarTimer,
          color: '#7efce0',
          debuff: false,
        });
      }
      if (this.buffs.domainCastLockTimer > 0) {
        badges.push({
          icon: '✦',
          label: 'Triển Khai Lãnh Địa',
          time: this.buffs.domainCastLockTimer,
          color: '#ffe07d',
          debuff: false,
        });
      }

      // Debuffs
      if (this.debuffs.domainLockTimer > 0) {
        badges.push({ icon: '⛓', label: 'Lãnh Địa Khóa', time: this.debuffs.domainLockTimer, color: '#ff8a5c', debuff: true });
      }
      if (this.debuffs.petrifyTimer > 0) {
        badges.push({ icon: '🪨', label: 'Hóa Đá', time: this.debuffs.petrifyTimer, color: '#e3ad4b', debuff: true });
      }
      if (this.debuffs.freezeTimer > 0) {
        badges.push({ icon: '🧊', label: 'Đóng Băng', time: this.debuffs.freezeTimer, color: '#a8ecff', debuff: true });
      }
      if (this.debuffs.rootTimer > 0) {
        badges.push({ icon: '🌿', label: 'Trói Chân', time: this.debuffs.rootTimer, color: '#63f29a', debuff: true });
      }
      if (this.debuffs.poisonTimer > 0) {
        badges.push({ icon: '☠', label: 'Trúng Độc', time: this.debuffs.poisonTimer, color: '#5be882', debuff: true });
      }
      if (this.debuffs.slowTimer > 0) {
        badges.push({ icon: '🌊', label: 'Chậm -25%', time: this.debuffs.slowTimer, color: '#38a2ff', debuff: true });
      }
      if (this.debuffs.atkSlowTimer > 0) {
        badges.push({ icon: '❄', label: 'Giảm Tốc Đánh', time: this.debuffs.atkSlowTimer, color: '#9ee8ff', debuff: true });
      }

      return badges;
    }
  }

  /**
   * Bộ thực thi combat: Tính sát thương, hồi máu, đổi nhân vật và thi triển toàn bộ kỹ năng E/Q
   */
  class SkillExecutor {
    constructor(context) {
      // context: { vfx, audio, onUltimateCast, onCameraShake, onHitstop, isMatchRunning }
      this.ctx = context || {};
    }

    _isMatchRunning() {
      return typeof this.ctx.isMatchRunning === 'function' ? !!this.ctx.isMatchRunning() : true;
    }

    _distXZ(a, b) {
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      return Math.sqrt(dx * dx + dz * dz);
    }

    _faceTarget(actorTeam, targetTeam) {
      const dx = targetTeam.pos.x - actorTeam.pos.x;
      const dz = targetTeam.pos.z - actorTeam.pos.z;
      if (dx * dx + dz * dz > 0.0001) {
        actorTeam.yaw = Math.atan2(dx, dz);
      }
    }

    _getTargetCenter(team) {
      if (typeof THREE !== 'undefined') {
        return new THREE.Vector3(team.pos.x, 1.25, team.pos.z);
      }
      return { x: team.pos.x, y: 1.25, z: team.pos.z };
    }

    /**
     * Chuyển đổi nhân vật (Phím 1-4) tại đúng vị trí hiện tại kèm khóa 1 giây
     */
    trySwitch(team, targetSlot) {
      const C = Game.Config.CONSTANTS;
      if (targetSlot < 0 || targetSlot > 3) return false;
      if (targetSlot === team.activeSlot) return false;
      if (team.switchCooldown > 0) return false;
      if (team.isHardCC() || !team.isAlive()) return false;

      team.activeSlot = targetSlot;
      team.switchCooldown = C.SWITCH_COOLDOWN;
      team.comboIndex = 0;
      team.attackCooldown = Math.min(team.attackCooldown, 0.14);
      team.stats.switchCount += 1;
      team.syncRigVisibility();
      const newRig = team.getActiveRig();
      if (newRig && typeof newRig.resetAnimation === 'function') {
        newRig.resetAnimation();
      }

      const cfg = team.getActiveConfig();
      const elem = Game.Config.ELEMENTS[cfg.element] || Game.Config.ELEMENTS.fire;
      if (this.ctx.vfx) {
        this.ctx.vfx.spawnSwitchBurst(team.pos, elem.colorInt);
      }
      if (this.ctx.audio) {
        this.ctx.audio.playSwitch();
      }
      return true;
    }

    /**
     * Áp dụng sát thương lên mục tiêu: trừ Khiên Nham -> trừ HP chung -> kích hoạt 4 Quả Cầu Nước (5% hồi máu)
     */
    applyDamage(attacker, defender, rawAmount, elementKey, opts) {
      if (!this._isMatchRunning() || !defender || !defender.isAlive() || rawAmount <= 0) return 0;
      const options = opts || {};
      const amount = Math.max(1, Math.round(rawAmount));
      const elem = Game.Config.ELEMENTS[elementKey] || Game.Config.ELEMENTS.fire;

      let toShield = amount;
      let directToHp = 0;

      // Băng E xuyên giáp / phá khiên mạnh
      if (options.pierceRatio && defender.shield > 0) {
        directToHp = Math.round(amount * options.pierceRatio);
        toShield = amount - directToHp;
      }

      let shieldAbsorbed = 0;
      let overflowToHp = toShield;
      if (defender.shield > 0 && defender.shieldTimer > 0) {
        const shieldMult = options.shieldMultiplier || 1.0;
        const effectiveShieldDmg = Math.round(toShield * shieldMult);
        if (defender.shield >= effectiveShieldDmg) {
          defender.shield -= effectiveShieldDmg;
          shieldAbsorbed = toShield;
          overflowToHp = 0;
        } else {
          const ratioAbsorbed = defender.shield / Math.max(1, effectiveShieldDmg);
          shieldAbsorbed = Math.round(toShield * ratioAbsorbed);
          overflowToHp = toShield - shieldAbsorbed;
          defender.shield = 0;
          defender.shieldTimer = 0;
          if (this.ctx.vfx) {
            this.ctx.vfx.spawnFloatingText(defender.pos, 'VỠ KHIÊN!', 'shield', '#ffe07d');
            this.ctx.vfx.spawnParticleBurst(this._getTargetCenter(defender), 0xf5c851, 22, 8, 0.6, 0.5);
          }
        }
      }

      const finalHpDamage = Math.max(0, directToHp + overflowToHp);
      defender.hp = Math.max(0, defender.hp - finalHpDamage);

      if (attacker) {
        attacker.stats.damageDealt += amount;
      }

      // Hiển thị Floating Combat Text theo màu nguyên tố
      if (this.ctx.vfx) {
        const txtKind = options.heavy ? 'heavy' : 'normal';
        const label = shieldAbsorbed > 0 && finalHpDamage === 0
          ? '-' + amount + ' (Khiên)'
          : '-' + amount;
        this.ctx.vfx.spawnFloatingText(defender.pos, label, txtKind, elem.colorHex);
        if (!options.skipHitSparks) {
          this.ctx.vfx.spawnParticleBurst(
            this._getTargetCenter(defender),
            elem.colorInt,
            options.heavy ? 24 : 12,
            options.heavy ? 9.5 : 5.5,
            options.heavy ? 0.65 : 0.42,
            0.42
          );
        }
      }

      if (this.ctx.audio && !options.silent) {
        this.ctx.audio.playHit(elementKey, !!options.heavy);
      }
      if (options.heavy && this.ctx.onHitstop) {
        this.ctx.onHitstop(Game.Config.CONSTANTS.HITSTOP_HEAVY);
      }
      if (options.shake && this.ctx.onCameraShake) {
        this.ctx.onCameraShake(options.shake);
      }

      // Buff HP Q (4 Quả Cầu Nước): 5% tổng sát thương nhận vào chuyển hóa ngược thành hồi HP!
      if (defender.hp > 0 && defender.buffs.waterOrbsTimer > 0 && amount > 0) {
        const convertHeal = Math.max(1, Math.round(amount * 0.05));
        this.applyHeal(defender, convertHeal, { silent: true, quietText: false });
      }

      return amount;
    }

    /**
     * Hồi phục HP cho thanh máu chung
     */
    applyHeal(team, amount, opts) {
      if (!this._isMatchRunning() || !team || !team.isAlive() || amount <= 0) return 0;
      const options = opts || {};
      const missing = team.maxHp - team.hp;
      const actual = Math.min(missing, Math.round(amount));
      if (actual <= 0) return 0;

      team.hp += actual;
      team.stats.totalHealed += actual;

      if (this.ctx.vfx && !options.quietText) {
        const prefix = options.tag ? '+' + actual + ' ' + options.tag : '+' + actual;
        this.ctx.vfx.spawnFloatingText(team.pos, prefix, 'heal', '#62ff9e');
      }
      if (this.ctx.audio && !options.silent) {
        this.ctx.audio.playHealChime(false);
      }
      return actual;
    }

    /**
     * Đánh thường (Chuột trái — Chuỗi combo 3-4 đòn tùy vũ khí)
     */
    executeBasicAttack(attacker, defender) {
      if (!attacker.isAlive() || !defender.isAlive()) return false;
      if (attacker.isHardCC() || attacker.attackCooldown > 0) return false;

      const cfg = attacker.getActiveConfig();
      const elem = Game.Config.ELEMENTS[cfg.element] || Game.Config.ELEMENTS.fire;
      const atkSpeedMult = attacker.getAttackSpeedMultiplier();
      const cd = cfg.attackCooldown / atkSpeedMult;

      // Luôn tự động xoay hướng về phía kẻ địch khi tấn công (Aimlock)
      this._faceTarget(attacker, defender);

      const comboIdx = attacker.comboIndex;
      attacker.comboIndex = (comboIdx + 1) % cfg.comboLength;
      attacker.comboResetTimer = 1.65;
      attacker.attackCooldown = cd;

      const rig = attacker.getActiveRig();
      if (rig) {
        rig.setAnimation('attack', Math.min(0.42, cd * 0.95), comboIdx);
      }
      if (this.ctx.audio) {
        this.ctx.audio.playAttackSwing(cfg.weaponType, comboIdx);
      }

      const effectiveAtk = attacker.getEffectiveAtk(cfg);
      const comboMult = comboIdx === cfg.comboLength - 1 ? 1.32 : 1.0 + comboIdx * 0.08;
      const isHeavyFinisher = comboIdx === cfg.comboLength - 1;
      const dist = this._distXZ(attacker.pos, defender.pos);

      // Kiểm tra Hỏa Kiếm Khí (Fire DPS E): 5 đòn đánh thường phóng kiếm khí lửa hình bán nguyệt khóa mục tiêu!
      const fireBladeReady =
        cfg.role === 'dps' &&
        cfg.element === 'fire' &&
        attacker.buffs.fireBladeCharges > 0 &&
        attacker.buffs.fireBladeTimer > 0;

      if (fireBladeReady) {
        attacker.buffs.fireBladeCharges -= 1;
        if (attacker.buffs.fireBladeCharges <= 0) {
          attacker.buffs.fireBladeTimer = 0;
        }
        const startPos = rig ? rig.getWeaponTipWorldPos() : this._getTargetCenter(attacker);
        const waveDmg = effectiveAtk * 1.68;
        if (this.ctx.vfx) {
          this.ctx.vfx.spawnSlashArc(attacker.pos, attacker.yaw, 0xff4214, 0xffd24d, 3.4, comboIdx);
          this.ctx.vfx.spawnFireCrescentWave(
            startPos,
            () => this._getTargetCenter(defender),
            () => {
              this.applyDamage(attacker, defender, waveDmg, 'fire', {
                heavy: true,
                shake: 0.24,
                skipHitSparks: true,
              });
            },
            3.0
          );
        } else {
          this.applyDamage(attacker, defender, waveDmg, 'fire', { heavy: true });
        }
      }

      const dpsVfxScale = cfg.role === 'dps' ? 3.0 : 1.0;

      if (cfg.isRanged) {
        // Đòn đánh tầm xa khóa mục tiêu (Mộc DPS phóng to gấp 3x)
        const startPos = rig ? rig.getWeaponTipWorldPos() : this._getTargetCenter(attacker);
        const dmg = effectiveAtk * comboMult;
        if (this.ctx.vfx) {
          this.ctx.vfx.spawnRangedBolt(
            startPos,
            () => this._getTargetCenter(defender),
            elem.colorInt,
            elem.secondaryInt,
            29,
            () => {
              this.applyDamage(attacker, defender, dmg, cfg.element, {
                heavy: isHeavyFinisher,
                skipHitSparks: true,
              });
            },
            dpsVfxScale
          );
        } else {
          this.applyDamage(attacker, defender, dmg, cfg.element, { heavy: isHeavyFinisher });
        }
      } else {
        // Cận chiến: tiến nhẹ về phía mục tiêu + vệt chém bán nguyệt (DPS to gấp 3 lần!)
        const lungeDist = Math.min(0.65, Math.max(0, dist - 2.2));
        if (!attacker.isRooted() && lungeDist > 0.05) {
          attacker.pos.x += Math.sin(attacker.yaw) * lungeDist;
          attacker.pos.z += Math.cos(attacker.yaw) * lungeDist;
        }
        if (this.ctx.vfx && !fireBladeReady) {
          const baseArcScale = cfg.weaponType === 'greatsword' || cfg.weaponType === 'hammer' ? 1.22 : 1.0;
          this.ctx.vfx.spawnSlashArc(
            attacker.pos,
            attacker.yaw,
            elem.colorInt,
            elem.secondaryInt,
            baseArcScale * dpsVfxScale,
            comboIdx
          );
        }

        const hitRange = cfg.attackRange + 1.45;
        if (dist <= hitRange) {
          const dmg = effectiveAtk * comboMult;
          this.applyDamage(attacker, defender, dmg, cfg.element, {
            heavy: isHeavyFinisher,
            shake: isHeavyFinisher ? 0.16 : 0,
          });
        }
      }

      return true;
    }

    /**
     * Thi triển Chiêu Nguyên Tố (Phím E) — Auto-Hit / Homing trong phạm vi chiến đấu
     */
    executeSkillE(attacker, defender) {
      const C = Game.Config.CONSTANTS;
      if (!attacker.isAlive() || !defender.isAlive()) return false;
      if (attacker.isHardCC()) return false;

      const cdObj = attacker.getActiveCooldowns();
      if (cdObj.e > 0) return false;

      const cfg = attacker.getActiveConfig();
      const dist = this._distXZ(attacker.pos, defender.pos);
      const isSelfSkill = cfg.role === 'tank' || cfg.role === 'buff' || cfg.role === 'heal' ||
        (cfg.role === 'dps' && (cfg.element === 'fire' || cfg.element === 'lightning'));
      if (!isSelfSkill && dist > C.COMBAT_SKILL_RANGE) return false;

      this._faceTarget(attacker, defender);
      cdObj.e = cfg.skillE.cooldown;

      const rig = attacker.getActiveRig();
      if (rig) rig.setAnimation('castE', 0.45);
      if (this.ctx.audio) this.ctx.audio.playSkillE(cfg.element);

      const effectiveAtk = attacker.getEffectiveAtk(cfg);
      const vfx = this.ctx.vfx;

      // === SLOT 1: DPS E ===
      if (cfg.role === 'dps') {
        if (cfg.element === 'fire') {
          // Hỏa E: Kiếm rực lửa, 5 đòn đánh thường kế tiếp (tối đa 10s) phóng kiếm khí lửa bán nguyệt
          attacker.buffs.fireBladeCharges = cfg.skillE.charges || 5;
          attacker.buffs.fireBladeTimer = cfg.skillE.duration || 10;
          if (vfx) {
            vfx.spawnShockwave(attacker.pos, 0xff4514, 4.2, 0.42);
            vfx.spawnParticleBurst(this._getTargetCenter(attacker), 0xff6b24, 24, 6.5, 0.55, 0.5);
            vfx.spawnFloatingText(attacker.pos, 'HỎA KIẾM KHÍ x5!', 'status', '#ff7033');
          }
        } else if (cfg.element === 'lightning') {
          // Lôi E mới: Tăng tốc độ (+22% chạy, +25% tốc đánh) + +20% ATK cân bằng (7s)
          // đồng thời phóng tia sét làm giảm 25% tốc độ tấn công của đối thủ trong 5s!
          attacker.buffs.lightningSpeedTimer = cfg.skillE.duration || 7;
          defender.debuffs.atkSlowTimer = Math.max(defender.debuffs.atkSlowTimer, 5.0);
          const zapDmg = effectiveAtk * 0.75;
          this.applyDamage(attacker, defender, zapDmg, 'lightning', { heavy: false, shake: 0.22 });
          if (vfx) {
            vfx.spawnShockwave(attacker.pos, 0x9d6dff, 8.5, 0.48);
            vfx.spawnParticleBurst(this._getTargetCenter(attacker), 0x8ef2ff, 34, 9.5, 0.65, 0.5);
            vfx.spawnLightningZapE(attacker.pos, defender.pos);
            vfx.spawnFloatingText(attacker.pos, 'LÔI CHẤN (+TỐC & +20% ATK)!', 'status', '#b494ff');
            vfx.spawnFloatingText(defender.pos, 'GIẢM TỐC ĐÁNH -25%!', 'status', '#9ee8ff');
          }
        } else if (cfg.element === 'water') {
          // Thủy E: 3 nhát chém sóng nước khóa mục tiêu + làm chậm 25% trong 3s
          const waveDmg = effectiveAtk * 1.42;
          if (vfx) {
            vfx.spawnWaterWavesE(
              () => attacker.pos,
              () => this._getTargetCenter(defender),
              (idx) => {
                if (!this._isMatchRunning() || !defender.isAlive()) return;
                this.applyDamage(attacker, defender, waveDmg, 'water', {
                  heavy: idx === 2,
                  skipHitSparks: true,
                });
                if (idx === 0 && defender.isAlive()) {
                  defender.debuffs.slowTimer = Math.max(defender.debuffs.slowTimer, 3.0);
                  vfx.spawnFloatingText(defender.pos, 'GIẢM TỐC -25%!', 'status', '#4dc3ff');
                }
              }
            );
          } else {
            this.applyDamage(attacker, defender, waveDmg * 3, 'water', { heavy: true });
            defender.debuffs.slowTimer = Math.max(defender.debuffs.slowTimer, 3.0);
          }
        } else if (cfg.element === 'wood') {
          // Mộc E: Dây leo gai trói chân 1.5s + độc theo thời gian 4s
          const initDmg = effectiveAtk * 1.45;
          this.applyDamage(attacker, defender, initDmg, 'wood', { heavy: false });
          defender.debuffs.rootTimer = Math.max(defender.debuffs.rootTimer, 1.5);
          defender.debuffs.poisonTimer = 4.0;
          defender.debuffs.poisonTickAccum = 0;
          defender.debuffs.poisonTicksLeft = 5;
          defender.debuffs.poisonDamagePerTick = Math.round(effectiveAtk * 0.62);
          defender.debuffs.poisonSourceTeam = attacker;
          if (vfx) {
            vfx.spawnWoodVinesE(defender.pos, 1.5);
            vfx.spawnFloatingText(defender.pos, 'TRÓI CHÂN 1.5s!', 'status', '#63f29a');
          }
        } else if (cfg.element === 'ice') {
          // Băng E: 5 mảnh băng tinh khóa mục tiêu xuyên giáp/phá khiên + giảm tốc đánh địch 30% trong 4s
          const shardDmg = effectiveAtk * 0.85;
          if (vfx) {
            vfx.spawnIceShardsE(
              attacker.pos,
              () => this._getTargetCenter(defender),
              (idx) => {
                if (!this._isMatchRunning() || !defender.isAlive()) return;
                this.applyDamage(attacker, defender, shardDmg, 'ice', {
                  heavy: idx === 4,
                  pierceRatio: 0.35,
                  shieldMultiplier: 1.4,
                  skipHitSparks: true,
                });
                if (idx === 0 && defender.isAlive()) {
                  defender.debuffs.atkSlowTimer = Math.max(defender.debuffs.atkSlowTimer, 4.0);
                  vfx.spawnFloatingText(defender.pos, 'GIẢM TỐC ĐÁNH!', 'status', '#a8ecff');
                }
              }
            );
          } else {
            this.applyDamage(attacker, defender, shardDmg * 5, 'ice', {
              heavy: true,
              pierceRatio: 0.35,
              shieldMultiplier: 1.4,
            });
            defender.debuffs.atkSlowTimer = Math.max(defender.debuffs.atkSlowTimer, 4.0);
          }
        }
      }
      // === SLOT 2: TANKER E ===
      else if (cfg.role === 'tank') {
        // Khiên Nham = 50% HP hiện tại, duy trì tối đa 10s ngay cả khi đổi nhân vật
        const shieldAmount = Math.max(1, Math.round(attacker.hp * 0.50));
        attacker.shield = shieldAmount;
        attacker.shieldMax = shieldAmount;
        attacker.shieldTimer = cfg.skillE.duration || 10.0;
        if (vfx) {
          vfx.spawnGeoShieldCast(attacker.pos);
          vfx.spawnFloatingText(attacker.pos, '+' + shieldAmount + ' KHIÊN NHAM!', 'shield', '#ffe07d');
        }
      }
      // === SLOT 3: BUFF E ===
      else if (cfg.role === 'buff') {
        if (cfg.key === 'buff_atk') {
          // Buff ATK E: +35% tốc độ đánh cho DPS trong 8s + DPS phát sáng đỏ rực & đốm lửa bay quanh
          attacker.buffs.buffAtkSpeedTimer = cfg.skillE.duration || 8.0;
          if (vfx) {
            vfx.spawnShockwave(attacker.pos, 0xff4c29, 4.8, 0.45);
            vfx.spawnParticleBurst(this._getTargetCenter(attacker), 0xff6e3b, 26, 6.5, 0.55, 0.55);
            vfx.spawnFloatingText(attacker.pos, 'TỐC ĐÁNH DPS +35%!', 'status', '#ff704d');
          }
        } else {
          // Buff HP E: Cường hóa nội tại hồi máu 5s -> chu kỳ 2s, hồi 15% HP đã mất
          attacker.buffs.boostedRegenTimer = cfg.skillE.duration || 5.0;
          attacker.regenTimer = Math.min(attacker.regenTimer, C.BOOSTED_REGEN_INTERVAL);
          if (vfx) {
            vfx.spawnShockwave(attacker.pos, 0x4be3d8, 4.5, 0.45);
            vfx.spawnParticleBurst(this._getTargetCenter(attacker), 0x62ffa8, 22, 5.5, 0.5, 0.55);
            vfx.spawnFloatingText(attacker.pos, 'HỒI NỘI TẠI 2s / 15%!', 'heal', '#62ff9e');
          }
        }
      }
      // === SLOT 4: HEAL E ===
      else if (cfg.role === 'heal') {
        // Lập tức hồi 30% HP tối đa + ánh sáng xanh ngọc bùng lên quanh thân
        const healAmt = Math.round(attacker.maxHp * 0.30);
        this.applyHeal(attacker, healAmt, { silent: true, tag: 'HP' });
        if (vfx) {
          vfx.spawnHealBurstE(() => attacker.pos);
        }
      }

      return true;
    }

    /**
     * Thi triển Chiêu Nộ (Phím Q) — Đổi màu bầu trời thời gian thực + Đại chiêu tự khóa mục tiêu!
     */
    executeSkillQ(attacker, defender, elapsedTime) {
      const C = Game.Config.CONSTANTS;
      if (!attacker.isAlive() || !defender.isAlive()) return false;
      if (attacker.isHardCC()) return false;

      const cdObj = attacker.getActiveCooldowns();
      if (cdObj.q > 0) return false;

      const cfg = attacker.getActiveConfig();
      const dist = this._distXZ(attacker.pos, defender.pos);
      const isSelfUlt = cfg.role === 'buff' || cfg.role === 'heal';
      if (!isSelfUlt && dist > C.COMBAT_SKILL_RANGE) return false;

      this._faceTarget(attacker, defender);
      cdObj.q = cfg.skillQ.cooldown;
      attacker.lastUltimateTime = elapsedTime || 0;

      const rig = attacker.getActiveRig();
      if (rig) {
        rig.setAnimation(cfg.role === 'heal' ? 'healQ' : 'castQ', 0.65);
      }

      const elemCfg = Game.Config.ELEMENTS[cfg.element] || Game.Config.ELEMENTS.fire;
      const skyDuration =
        cfg.element === 'fire' ? 4.55 :
        cfg.element === 'lightning' ? 4.35 :
        cfg.element === 'water' ? 4.15 :
        cfg.element === 'wood' ? 4.6 :
        cfg.element === 'ice' ? 4.75 :
        cfg.element === 'light' ? 4.2 :
        cfg.element === 'geo' ? 2.6 : 0;

      if (this.ctx.onUltimateCast) {
        this.ctx.onUltimateCast(attacker, cfg, elemCfg.sky, skyDuration);
      }
      if (this.ctx.audio) {
        this.ctx.audio.playUltimate(cfg.element);
      }

      const effectiveAtk = attacker.getEffectiveAtk(cfg);
      const vfx = this.ctx.vfx;

      // === SLOT 1: DPS Q — LÃNH ĐỊA KHÔNG GIAN (CẢ NGƯỜI CHƠI VÀ ĐỊCH ĐỀU BẤT ĐỘNG, TỔNG SÁT THƯƠNG KHÔNG ĐỔI) ===
      if (cfg.role === 'dps') {
        if (cfg.element === 'fire') {
          const dur = 4.65;
          attacker.buffs.domainCastLockTimer = Math.max(attacker.buffs.domainCastLockTimer, dur);
          defender.debuffs.domainLockTimer = Math.max(defender.debuffs.domainLockTimer, dur);
          attacker.buffs.goldenFireAuraTimer = dur;
          if (this.ctx.onDomainMode) this.ctx.onDomainMode('lava', dur);
          if (vfx) vfx.spawnFloatingText(defender.pos, 'THẬP LONG VIÊM NGỤC!', 'status', '#ff8c33');

          // 10 con rồng lửa — tổng sát thương giữ nguyên 7.35 * effectiveAtk
          const perDragonDmg = effectiveAtk * 0.735;
          if (vfx) {
            vfx.spawnFireDragonsUltimate(
              () => attacker.pos,
              () => this._getTargetCenter(defender),
              {
                onCasterLift: (y) => { attacker.domainLiftY = y; },
                onDragonHit: (idx) => {
                  this.applyDamage(attacker, defender, perDragonDmg, 'fire', {
                    heavy: idx === 9,
                    shake: idx === 9 ? 0.85 : 0.28,
                    skipHitSparks: true,
                  });
                },
              }
            );
          } else {
            this.applyDamage(attacker, defender, perDragonDmg * 10, 'fire', { heavy: true });
          }
        } else if (cfg.element === 'lightning') {
          const dur = 4.25;
          attacker.buffs.domainCastLockTimer = Math.max(attacker.buffs.domainCastLockTimer, dur);
          defender.debuffs.domainLockTimer = Math.max(defender.debuffs.domainLockTimer, dur);
          if (this.ctx.onDomainMode) this.ctx.onDomainMode('dark_thunder', dur);
          if (vfx) vfx.spawnFloatingText(defender.pos, 'TỨ THIẾT LÔI CHƯỞNG!', 'status', '#b494ff');

          // 10 bàn tay khổng lồ — tổng sát thương giữ nguyên 7.8 * effectiveAtk
          const perHandDmg = effectiveAtk * 0.78;
          if (vfx) {
            vfx.spawnLightningDragonUltimate(
              () => attacker.pos,
              () => this._getTargetCenter(defender),
              {
                onHandImpact: (idx) => {
                  if (!this._isMatchRunning() || !defender.isAlive()) return;
                  this.applyDamage(attacker, defender, perHandDmg, 'lightning', {
                    heavy: idx === 9,
                    shake: idx === 9 ? 1.1 : 0.32,
                    skipHitSparks: true,
                  });
                },
              }
            );
          } else {
            this.applyDamage(attacker, defender, perHandDmg * 10, 'lightning', { heavy: true });
          }
        } else if (cfg.element === 'water') {
          const dur = 4.0;
          attacker.buffs.domainCastLockTimer = Math.max(attacker.buffs.domainCastLockTimer, dur);
          defender.debuffs.domainLockTimer = Math.max(defender.debuffs.domainLockTimer, dur);
          if (vfx) vfx.spawnFloatingText(defender.pos, 'THẤT SẮC VÒI RỒNG!', 'status', '#5cf0ff');

          // Tổng sát thương giữ nguyên (~8.28 * effectiveAtk qua 6 nhịp)
          const tickDmg = effectiveAtk * 1.38;
          if (vfx) {
            vfx.spawnWaterTsunamiQ(() => defender.pos, dur, () => {
              this.applyDamage(attacker, defender, tickDmg, 'water', {
                heavy: false,
                shake: 0.22,
                skipHitSparks: true,
              });
            });
          } else {
            this.applyDamage(attacker, defender, tickDmg * 6, 'water', { heavy: true });
          }
        } else if (cfg.element === 'wood') {
          const dur = 4.6;
          attacker.buffs.domainCastLockTimer = Math.max(attacker.buffs.domainCastLockTimer, dur);
          defender.debuffs.domainLockTimer = Math.max(defender.debuffs.domainLockTimer, dur);
          if (this.ctx.onDomainMode) this.ctx.onDomainMode('wood_green', dur);
          if (vfx) vfx.spawnFloatingText(defender.pos, 'KHÔNG GIAN ĐẠI CỔ THỤ!', 'status', '#63f29a');

          // Tổng sát thương giữ nguyên 1.6 + 5.8 = 7.4 * effectiveAtk
          const bindDmg = effectiveAtk * 1.6;
          const explodeDmg = effectiveAtk * 5.8;
          if (vfx) {
            vfx.spawnWoodTreeQ(
              () => attacker.pos,
              () => defender.pos,
              dur,
              {
                onCasterLift: (y) => { attacker.domainLiftY = y; },
                onBind: () => {
                  if (!this._isMatchRunning() || !defender.isAlive()) return;
                  this.applyDamage(attacker, defender, bindDmg, 'wood', { heavy: false, shake: 0.22 });
                },
                onExplode: () => {
                  if (!this._isMatchRunning() || !defender.isAlive()) return;
                  this.applyDamage(attacker, defender, explodeDmg, 'wood', {
                    heavy: true,
                    shake: 0.92,
                    skipHitSparks: true,
                  });
                },
              }
            );
          } else {
            this.applyDamage(attacker, defender, bindDmg + explodeDmg, 'wood', { heavy: true });
          }
        } else if (cfg.element === 'ice') {
          const dur = 4.65;
          attacker.buffs.domainCastLockTimer = Math.max(attacker.buffs.domainCastLockTimer, dur);
          defender.debuffs.domainLockTimer = Math.max(defender.debuffs.domainLockTimer, dur);
          attacker.buffs.whiteIceAuraTimer = dur;
          if (vfx) vfx.spawnFloatingText(defender.pos, 'THÁI CỰC BĂNG LONG KIẾM!', 'status', '#d6f7ff');

          // Tổng sát thương giữ nguyên 1.4 + 10*0.20 + 3.4 = 6.8 * effectiveAtk
          const trapDmg = effectiveAtk * 1.4;
          const smallSwordDmg = effectiveAtk * 0.20;
          const pierceDmg = effectiveAtk * 3.4;
          if (vfx) {
            vfx.spawnIcePillarQ(() => defender.pos, {
              onTargetLift: (y) => { defender.domainLiftY = y; },
              onTrapHit: () => {
                if (!this._isMatchRunning() || !defender.isAlive()) return;
                this.applyDamage(attacker, defender, trapDmg, 'ice', { heavy: false, shake: 0.32 });
              },
              onSmallSwordHit: () => {
                if (!this._isMatchRunning() || !defender.isAlive()) return;
                this.applyDamage(attacker, defender, smallSwordDmg, 'ice', { heavy: false, skipHitSparks: true });
              },
              onImpact: () => {
                if (!this._isMatchRunning() || !defender.isAlive()) return;
                this.applyDamage(attacker, defender, pierceDmg, 'ice', {
                  heavy: true,
                  shake: 0.88,
                  skipHitSparks: true,
                });
                if (defender.isAlive()) {
                  defender.debuffs.freezeTimer = Math.max(defender.debuffs.freezeTimer, 1.5);
                  vfx.spawnFloatingText(defender.pos, 'ĐÓNG BĂNG 1.5s!', 'status', '#b8f4ff');
                }
              },
            });
          } else {
            this.applyDamage(attacker, defender, trapDmg + smallSwordDmg * 10 + pierceDmg, 'ice', { heavy: true });
            defender.debuffs.freezeTimer = Math.max(defender.debuffs.freezeTimer, 1.5);
          }
        }
      }
      // === SLOT 2: TANKER Q ===
      else if (cfg.role === 'tank') {
        // Thiên thạch khổng lồ rơi ầm xuống kẻ địch: sát thương trung bình + hóa đá khống chế hoàn toàn 2s
        const dmg = effectiveAtk * 4.8;
        if (vfx) {
          vfx.spawnGeoMeteorQ(() => defender.pos, () => {
            if (!this._isMatchRunning() || !defender.isAlive()) return;
            this.applyDamage(attacker, defender, dmg, 'geo', {
              heavy: true,
              shake: 0.9,
              skipHitSparks: true,
            });
            if (defender.isAlive()) {
              defender.debuffs.petrifyTimer = Math.max(defender.debuffs.petrifyTimer, 2.0);
              vfx.spawnFloatingText(defender.pos, 'HÓA ĐÁ 2.0s!', 'status', '#ffd26b');
            }
          });
        } else {
          this.applyDamage(attacker, defender, dmg, 'geo', { heavy: true });
          defender.debuffs.petrifyTimer = Math.max(defender.debuffs.petrifyTimer, 2.0);
        }
      }
      // === SLOT 3: BUFF Q ===
      else if (cfg.role === 'buff') {
        if (cfg.key === 'buff_atk') {
          // Pháp trận vòng tròn xoay lớn 10s (+45% ATK khi đứng trong vòng), màu tự đổi theo hệ DPS!
          const dpsElemCfg = Game.Config.ELEMENTS[attacker.dpsElement] || Game.Config.ELEMENTS.fire;
          const dur = cfg.skillQ.duration || 10.0;
          const circlePos = typeof THREE !== 'undefined'
            ? attacker.pos.clone()
            : { x: attacker.pos.x, y: 0, z: attacker.pos.z };
          attacker.buffs.atkCircle = {
            pos: circlePos,
            timer: dur,
            duration: dur,
            radius: C.BUFF_CIRCLE_RADIUS,
            colorInt: dpsElemCfg.circleColor,
          };
          if (vfx) {
            vfx.spawnBuffAtkCircleQ(circlePos, dpsElemCfg.circleColor, dur);
            vfx.spawnFloatingText(attacker.pos, 'PHÁP TRẬN ATK +45%!', 'status', dpsElemCfg.colorHex);
          }
        } else {
          // Buff HP Q: 4 quả cầu nước xoay sau lưng 12s -> 5% sát thương nhận vào chuyển thành hồi HP
          const dur = cfg.skillQ.duration || 12.0;
          attacker.buffs.waterOrbsTimer = dur;
          if (vfx) {
            vfx.spawnShockwave(attacker.pos, 0x4be3d8, 5.2, 0.5);
            vfx.spawnParticleBurst(this._getTargetCenter(attacker), 0x62f2ff, 28, 6.5, 0.55, 0.6);
            vfx.spawnFloatingText(attacker.pos, 'TỨ THỦY CHÂU (5% HỒI)!', 'status', '#5cf0ff');
          }
        }
      }
      // === SLOT 4: HEAL Q ===
      else if (cfg.role === 'heal') {
        // Tung sách ma pháp mở xoay giữa không trung + Cột ánh sáng phủ toàn sân hồi 10% HP mỗi 0.5s trong 4s
        const dur = cfg.skillQ.duration || 4.0;
        attacker.buffs.healPillarTimer = dur;
        attacker.buffs.healPillarTickAccum = 0;
        attacker.buffs.healPillarTicksLeft = Math.round(dur / 0.5);
        if (vfx) {
          const castPos = typeof THREE !== 'undefined' && typeof attacker.pos.clone === 'function'
            ? attacker.pos.clone()
            : { x: attacker.pos.x, y: 0, z: attacker.pos.z };
          vfx.spawnHealPillarQ(castPos, dur);
          vfx.spawnFloatingText(attacker.pos, 'THÁNH QUANG TRỤ!', 'heal', '#7efce0');
        }
      }

      return true;
    }

    /**
     * Cập nhật toàn bộ bộ đếm thời gian (CD, nội tại hồi máu, buff, debuff, độc, Thánh Quang Trụ) mỗi frame
     */
    updateTeamTimers(team, dt) {
      const C = Game.Config.CONSTANTS;
      team.justRegened = false;

      // Giảm hồi chiêu của cả 4 nhân vật
      for (let i = 0; i < 4; i++) {
        if (team.cooldowns[i].e > 0) team.cooldowns[i].e = Math.max(0, team.cooldowns[i].e - dt);
        if (team.cooldowns[i].q > 0) team.cooldowns[i].q = Math.max(0, team.cooldowns[i].q - dt);
      }

      if (team.switchCooldown > 0) team.switchCooldown = Math.max(0, team.switchCooldown - dt);
      if (team.dashCooldown > 0) team.dashCooldown = Math.max(0, team.dashCooldown - dt);
      if (team.dashTimer > 0) team.dashTimer = Math.max(0, team.dashTimer - dt);
      if (team.attackCooldown > 0) team.attackCooldown = Math.max(0, team.attackCooldown - dt);
      if (team.comboResetTimer > 0) {
        team.comboResetTimer -= dt;
        if (team.comboResetTimer <= 0) team.comboIndex = 0;
      }

      // Khiên Nham
      if (team.shieldTimer > 0) {
        team.shieldTimer -= dt;
        if (team.shieldTimer <= 0) {
          team.shieldTimer = 0;
          team.shield = 0;
        }
      }

      // Buffs
      const b = team.buffs;
      if (b.fireBladeTimer > 0) {
        b.fireBladeTimer -= dt;
        if (b.fireBladeTimer <= 0) {
          b.fireBladeTimer = 0;
          b.fireBladeCharges = 0;
        }
      }
      if (b.lightningSpeedTimer > 0) b.lightningSpeedTimer = Math.max(0, b.lightningSpeedTimer - dt);
      if (b.buffAtkSpeedTimer > 0) b.buffAtkSpeedTimer = Math.max(0, b.buffAtkSpeedTimer - dt);
      if (b.boostedRegenTimer > 0) b.boostedRegenTimer = Math.max(0, b.boostedRegenTimer - dt);
      if (b.waterOrbsTimer > 0) b.waterOrbsTimer = Math.max(0, b.waterOrbsTimer - dt);
      if (b.goldenFireAuraTimer > 0) b.goldenFireAuraTimer = Math.max(0, b.goldenFireAuraTimer - dt);
      if (b.whiteIceAuraTimer > 0) b.whiteIceAuraTimer = Math.max(0, b.whiteIceAuraTimer - dt);
      if (b.domainCastLockTimer > 0) b.domainCastLockTimer = Math.max(0, b.domainCastLockTimer - dt);
      if (b.atkCircle) {
        b.atkCircle.timer -= dt;
        if (b.atkCircle.timer <= 0) b.atkCircle = null;
      }

      // Heal Q: hồi 10% HP tối đa mỗi 0.5 giây trong 4 giây (đủ 8 nhịp chính xác)
      if (b.healPillarTicksLeft > 0 && team.isAlive()) {
        b.healPillarTimer = Math.max(0, b.healPillarTimer - dt);
        b.healPillarTickAccum += dt;
        while (b.healPillarTicksLeft > 0 && (b.healPillarTickAccum >= 0.5 || b.healPillarTimer <= 0)) {
          b.healPillarTickAccum -= 0.5;
          b.healPillarTicksLeft -= 1;
          const healAmt = Math.round(team.maxHp * 0.10);
          this.applyHeal(team, healAmt, { silent: true });
        }
      } else if (b.healPillarTimer > 0) {
        b.healPillarTimer = Math.max(0, b.healPillarTimer - dt);
      }

      // Nội tại hồi máu định kỳ (Mặc định: 5s hồi 10% HP đã mất; Buff HP E: 2s hồi 15% HP đã mất)
      if (team.isAlive()) {
        const boosted = b.boostedRegenTimer > 0;
        const interval = boosted ? C.BOOSTED_REGEN_INTERVAL : C.PASSIVE_REGEN_INTERVAL;
        const ratio = boosted ? C.BOOSTED_REGEN_RATIO : C.PASSIVE_REGEN_RATIO;
        if (team.regenTimer > interval) team.regenTimer = interval;
        team.regenTimer -= dt;
        if (team.regenTimer <= 0) {
          team.regenTimer += interval;
          const missing = team.maxHp - team.hp;
          if (missing > 0) {
            const healAmt = Math.max(1, Math.round(missing * ratio));
            this.applyHeal(team, healAmt, { silent: true, tag: 'Nội tại' });
            team.justRegened = true;
          }
        }
      }

      // Debuffs & CC
      const d = team.debuffs;
      if (d.domainLockTimer > 0) d.domainLockTimer = Math.max(0, d.domainLockTimer - dt);
      if (d.petrifyTimer > 0) d.petrifyTimer = Math.max(0, d.petrifyTimer - dt);
      if (d.freezeTimer > 0) d.freezeTimer = Math.max(0, d.freezeTimer - dt);
      if (d.rootTimer > 0) d.rootTimer = Math.max(0, d.rootTimer - dt);
      if (d.slowTimer > 0) d.slowTimer = Math.max(0, d.slowTimer - dt);
      if (d.atkSlowTimer > 0) d.atkSlowTimer = Math.max(0, d.atkSlowTimer - dt);

      // Sát thương độc theo thời gian (Wood E — đúng 5 nhịp cố định trong 4 giây)
      if (d.poisonTicksLeft > 0 && team.isAlive()) {
        d.poisonTimer = Math.max(0, d.poisonTimer - dt);
        d.poisonTickAccum += dt;
        while (d.poisonTicksLeft > 0 && (d.poisonTickAccum >= 0.8 || d.poisonTimer <= 0)) {
          d.poisonTickAccum -= 0.8;
          d.poisonTicksLeft -= 1;
          if (d.poisonDamagePerTick > 0) {
            this.applyDamage(d.poisonSourceTeam, team, d.poisonDamagePerTick, 'wood', {
              heavy: false,
              silent: true,
              skipHitSparks: true,
            });
          }
        }
      } else if (d.poisonTimer > 0) {
        d.poisonTimer = Math.max(0, d.poisonTimer - dt);
      }
    }
  }

  Game.Skills = {
    TeamState,
    SkillExecutor,
    clamp,
  };
})(window);
