/**
 * js/ai.js
 * Bộ điều khiển AI Bot 3 cấp độ (Dễ – Trung Bình – Khó).
 * Tuân thủ đúng giao diện InputFrame tách biệt (độc lập với TeamState & CombatEngine),
 * có thể thay thế ngang hàng bằng NetworkInputController cho PvP Online sau này.
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  /**
   * Chọn đội hình ngẫu nhiên thông minh cho Bot (ưu tiên khác hệ DPS người chơi để đối kháng bắt mắt)
   */
  function pickBotLoadout(playerDpsElement, playerBuffBranch) {
    const allElements = Object.keys(Game.Config.DPS_VARIANTS);
    const others = allElements.filter((e) => e !== playerDpsElement);
    const dpsElement = others[Math.floor(Math.random() * others.length)] || 'lightning';
    const buffBranch = Math.random() < 0.55
      ? (playerBuffBranch === 'buff_atk' ? 'buff_hp' : 'buff_atk')
      : playerBuffBranch;
    return { dpsElement, buffBranch };
  }

  class AIController {
    constructor(difficulty) {
      this.difficulty = difficulty || 'medium';
      this.reset();
    }

    setDifficulty(difficulty) {
      this.difficulty = difficulty || 'medium';
      this.reset();
    }

    reset() {
      this.decisionTimer = 0.25;
      this.strafeDir = Math.random() < 0.5 ? 1 : -1;
      this.strafeTimer = 1.5;
      this.attackPauseTimer = 0;
      this.desiredSlot = 0;
      this.pendingMoveX = 0;
      this.pendingMoveZ = 0;
    }

    /**
     * Trả về InputFrame chuẩn:
     * { moveX, moveZ, dash, basicAttack, skillE, skillQ, switchSlot }
     * Trong đó moveZ (+1 tiến về đối thủ, -1 lùi), moveX (+1 vòng phải, -1 vòng trái).
     */
    computeInput(dt, selfTeam, enemyTeam, elapsedTime) {
      const frame = {
        moveX: 0,
        moveZ: 0,
        dash: false,
        basicAttack: false,
        skillE: false,
        skillQ: false,
        switchSlot: -1,
      };

      if (!selfTeam.isAlive() || !enemyTeam.isAlive() || selfTeam.isHardCC()) {
        return frame;
      }

      // Đổi hướng di chuyển vòng cung định kỳ cho sinh động
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeDir = Math.random() < 0.5 ? 1 : -1;
        this.strafeTimer = 1.2 + Math.random() * 1.6;
      }

      if (this.attackPauseTimer > 0) {
        this.attackPauseTimer -= dt;
      }

      const dx = enemyTeam.pos.x - selfTeam.pos.x;
      const dz = enemyTeam.pos.z - selfTeam.pos.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const hpRatio = selfTeam.hp / selfTeam.maxHp;
      const activeCfg = selfTeam.getActiveConfig();
      const cds = selfTeam.cooldowns;

      // 1. Ra quyết định chiến thuật theo tần suất từng độ khó
      this.decisionTimer -= dt;
      if (this.decisionTimer <= 0) {
        if (this.difficulty === 'easy') {
          this.decisionTimer = 0.55 + Math.random() * 0.35;
          this._decideEasy(frame, selfTeam, enemyTeam, dist, hpRatio, cds);
        } else if (this.difficulty === 'medium') {
          this.decisionTimer = 0.24 + Math.random() * 0.14;
          this._decideMedium(frame, selfTeam, enemyTeam, dist, hpRatio, cds);
        } else {
          this.decisionTimer = 0.10 + Math.random() * 0.06;
          this._decideHard(frame, selfTeam, enemyTeam, dist, hpRatio, cds, elapsedTime);
        }
      }

      // 2. Di chuyển & Đánh thường liên tục giữa các nhịp quyết định
      this._computeMovementAndBasic(frame, selfTeam, enemyTeam, dist, activeCfg);

      return frame;
    }

    /**
     * DỄ: Phản ứng chậm, chủ yếu đánh thường trên DPS, ít đổi tướng, dùng E/Q ngẫu nhiên
     */
    _decideEasy(frame, selfTeam, enemyTeam, dist, hpRatio, cds) {
      const slot = selfTeam.activeSlot;

      // Thỉnh thoảng mới đổi tướng
      if (selfTeam.switchCooldown <= 0) {
        if (hpRatio < 0.35 && cds[3].e <= 0 && Math.random() < 0.35 && slot !== 3) {
          frame.switchSlot = 3;
          return;
        }
        if (slot !== 0 && Math.random() < 0.45) {
          frame.switchSlot = 0;
          return;
        }
        if (slot === 0 && Math.random() < 0.12) {
          frame.switchSlot = Math.random() < 0.5 ? 1 : 2;
          return;
        }
      }

      // Dùng kỹ năng ngẫu nhiên không tối ưu
      if (cds[slot].e <= 0 && Math.random() < 0.28) {
        frame.skillE = true;
      } else if (cds[slot].q <= 0 && Math.random() < 0.18) {
        frame.skillQ = true;
      }

      // Có khoảng nghỉ giữa các đợt đánh thường để người chơi dễ thở
      if (Math.random() < 0.32) {
        this.attackPauseTimer = 0.55;
      }
      if (dist < 4.5 && selfTeam.dashCooldown <= 0 && Math.random() < 0.08) {
        frame.dash = true;
      }
    }

    /**
     * TRUNG BÌNH:
     * - Bật Khiên (Tank E) khi HP < 70%
     * - Đổi Heal khi HP < 45%
     * - Bật Buff trước khi xả chiêu DPS
     */
    _decideMedium(frame, selfTeam, enemyTeam, dist, hpRatio, cds) {
      const slot = selfTeam.activeSlot;
      const hasShield = selfTeam.shield > 0 && selfTeam.shieldTimer > 0;
      const isBuffHp = selfTeam.buffBranch === 'buff_hp';
      const buffSkillReady = isBuffHp
        ? (cds[2].q <= 0 && hpRatio < 0.94) || (cds[2].e <= 0 && hpRatio < 0.82)
        : cds[2].e <= 0 || cds[2].q <= 0;

      // Bước 1: Kiểm tra chuyển tướng ưu tiên TRƯỚC khi xả chiêu DPS (đảm bảo Heal / Khiên / Buff trước DPS!)
      if (selfTeam.switchCooldown <= 0) {
        // Ưu tiên 1: Hồi máu khi HP < 45%
        if (hpRatio < 0.45 && (cds[3].e <= 0 || cds[3].q <= 0)) {
          if (slot !== 3) {
            frame.switchSlot = 3;
            return;
          }
        }
        // Ưu tiên 2: Bật Khiên Nham khi HP < 70% và chưa có khiên
        if (hpRatio < 0.70 && !hasShield && cds[1].e <= 0) {
          if (slot !== 1) {
            frame.switchSlot = 1;
            return;
          }
        }
        // Ưu tiên 3: Bật Buff trước khi chuyển sang DPS xả chiêu
        if (buffSkillReady && (cds[0].e <= 2.5 || cds[0].q <= 3.0)) {
          if (slot !== 2) {
            frame.switchSlot = 2;
            return;
          }
        }
      }

      // Bước 2: Đang đứng trên nhân vật mục tiêu thì tung ngay chiêu của họ
      if (slot === 3) {
        if (hpRatio < 0.55 && cds[3].e <= 0) {
          frame.skillE = true;
          return;
        }
        if (hpRatio < 0.48 && cds[3].q <= 0) {
          frame.skillQ = true;
          return;
        }
      } else if (slot === 1) {
        if (!hasShield && hpRatio < 0.72 && cds[1].e <= 0) {
          frame.skillE = true;
          return;
        }
        if (cds[1].q <= 0 && Math.random() < 0.75) {
          frame.skillQ = true;
          return;
        }
      } else if (slot === 2) {
        if (isBuffHp) {
          if (cds[2].q <= 0 && hpRatio < 0.94) {
            frame.skillQ = true;
            return;
          }
          if (cds[2].e <= 0 && hpRatio < 0.85) {
            frame.skillE = true;
            return;
          }
        } else {
          if (cds[2].q <= 0) {
            frame.skillQ = true;
            return;
          }
          if (cds[2].e <= 0) {
            frame.skillE = true;
            return;
          }
        }
      } else if (slot === 0) {
        if (cds[0].e <= 0 && Math.random() < 0.85) {
          frame.skillE = true;
          return;
        }
        if (cds[0].q <= 0 && Math.random() < 0.75) {
          frame.skillQ = true;
          return;
        }
      }

      // Bước 3: Xong hỗ trợ thì quay lại DPS gây sát thương chủ lực
      if (selfTeam.switchCooldown <= 0 && slot !== 0) {
        frame.switchSlot = 0;
        return;
      }

      // Lướt né khi bị áp sát mà đang cầm tướng tầm xa
      const activeCfg = selfTeam.getActiveConfig();
      if (activeCfg.isRanged && dist < 5.0 && selfTeam.dashCooldown <= 0 && Math.random() < 0.45) {
        frame.dash = true;
      }
    }

    /**
     * KHÓ:
     * Chủ động né đòn, căn chuẩn combo (Buff E/Q -> Switch DPS xả E/Q -> Switch Tank bật khiên &
     * thả Thiên Thạch ngắt chiêu đối thủ -> Switch Heal hồi phục đúng lúc) tối ưu Switch CD 1s.
     */
    _decideHard(frame, selfTeam, enemyTeam, dist, hpRatio, cds, elapsedTime) {
      const slot = selfTeam.activeSlot;
      const hasShield = selfTeam.shield > 0 && selfTeam.shieldTimer > 0;
      const isBuffHp = selfTeam.buffBranch === 'buff_hp';
      const enemyBursting =
        enemyTeam.buffs.fireBladeCharges > 0 ||
        enemyTeam.buffs.lightningSpeedTimer > 0 ||
        enemyTeam.buffs.buffAtkSpeedTimer > 0 ||
        (enemyTeam.buffs.atkCircle && enemyTeam.buffs.atkCircle.timer > 0) ||
        (elapsedTime - enemyTeam.lastUltimateTime < 2.2);

      // === BƯỚC 1: Kiểm tra chuyển tướng chiến thuật TRƯỚC khi xả chiêu DPS ===
      if (selfTeam.switchCooldown <= 0) {
        // 1. Nguy cấp: Hồi máu tức thì bằng Heal E / Heal Q
        if ((hpRatio < 0.50 && cds[3].e <= 0) || (hpRatio < 0.42 && cds[3].q <= 0)) {
          if (slot !== 3) {
            frame.switchSlot = 3;
            return;
          }
        }

        // 2. Ngắt chiêu đối thủ bằng Thiên Thạch (Tank Q) hoặc mở Khiên kịp thời (Tank E)
        const wantTankInterrupt = enemyBursting && cds[1].q <= 0 && !enemyTeam.isHardCC();
        const wantTankShield = hpRatio < 0.78 && !hasShield && cds[1].e <= 0;
        if (wantTankInterrupt || wantTankShield) {
          if (slot !== 1) {
            frame.switchSlot = 1;
            return;
          }
        }

        // 3. Khởi động chuỗi Buff E + Buff Q TRƯỚC khi chuyển sang DPS xả chiêu
        const needBuff = isBuffHp
          ? (cds[2].q <= 0 && (hpRatio < 0.95 || enemyBursting)) || (cds[2].e <= 0 && hpRatio < 0.85)
          : (cds[2].q <= 0 || cds[2].e <= 0) && !(selfTeam.buffs.buffAtkSpeedTimer > 2 && selfTeam.buffs.atkCircle);
        if (needBuff && !enemyTeam.isHardCC()) {
          if (slot !== 2) {
            frame.switchSlot = 2;
            return;
          }
        }
      }

      // === BƯỚC 2: Đang đứng trên đúng nhân vật mục tiêu -> xả kỹ năng tối ưu ===
      if (slot === 3) {
        if (hpRatio < 0.56 && cds[3].e <= 0) {
          frame.skillE = true;
          return;
        }
        if (hpRatio < 0.46 && cds[3].q <= 0) {
          frame.skillQ = true;
          return;
        }
      } else if (slot === 1) {
        // Khi địch đang bùng sát thương -> thả Thiên Thạch ngắt chiêu TRƯỚC rồi mới bật Khiên!
        if (enemyBursting && cds[1].q <= 0 && !enemyTeam.isHardCC()) {
          frame.skillQ = true;
          return;
        }
        if (!hasShield && cds[1].e <= 0) {
          frame.skillE = true;
          return;
        }
        if (cds[1].q <= 0 && !enemyTeam.isHardCC()) {
          frame.skillQ = true;
          return;
        }
      } else if (slot === 2) {
        if (isBuffHp) {
          if (cds[2].q <= 0 && (hpRatio < 0.95 || enemyBursting)) {
            frame.skillQ = true;
            return;
          }
          if (cds[2].e <= 0 && hpRatio < 0.85) {
            frame.skillE = true;
            return;
          }
        } else {
          if (cds[2].q <= 0) {
            frame.skillQ = true;
            return;
          }
          if (cds[2].e <= 0) {
            frame.skillE = true;
            return;
          }
        }
      } else if (slot === 0) {
        // Trên DPS: Đã đủ Buff -> ưu tiên tung E trước rồi tung Q trong vòng tròn ATK để tối đa sát thương
        if (cds[0].e <= 0) {
          frame.skillE = true;
          return;
        }
        if (cds[0].q <= 0) {
          frame.skillQ = true;
          return;
        }
      }

      // === BƯỚC 3: Đã xả xong chiêu hỗ trợ/khiên hoặc địch bị khống chế -> quay ngay về DPS dồn sát thương ===
      if (selfTeam.switchCooldown <= 0 && slot !== 0) {
        frame.switchSlot = 0;
        return;
      }

      // === BƯỚC 4: Chủ động lướt né khi đối thủ đang lao vào hoặc đánh cận chiến ===
      if (selfTeam.dashCooldown <= 0) {
        const activeCfg = selfTeam.getActiveConfig();
        const enemyClose = dist < 4.4 && !enemyTeam.isHardCC();
        if (activeCfg.isRanged && dist < 5.5) {
          frame.dash = true;
        } else if (enemyClose && enemyBursting && Math.random() < 0.55) {
          frame.dash = true;
        } else if (!activeCfg.isRanged && dist > 9.5 && enemyTeam.isHardCC()) {
          // Lướt áp sát ngay khi đối thủ bị hóa đá/đóng băng!
          frame.dash = true;
        }
      }
    }

    /**
     * Tính vector di chuyển thông minh (giữ cự ly theo vũ khí, ưu tiên đứng trong vòng tròn Buff ATK Q)
     */
    _computeMovementAndBasic(frame, selfTeam, enemyTeam, dist, activeCfg) {
      const idealRange = activeCfg.isRanged ? 10.2 : Math.max(2.6, activeCfg.attackRange - 0.6);

      // Nếu Bot có vòng tròn Buff ATK Q đang hoạt động (độ khó Trung Bình / Khó), ưu tiên đứng trong vòng!
      if (this.difficulty !== 'easy' && selfTeam.buffs.atkCircle && selfTeam.buffs.atkCircle.timer > 0) {
        const c = selfTeam.buffs.atkCircle;
        const dxC = c.pos.x - selfTeam.pos.x;
        const dzC = c.pos.z - selfTeam.pos.z;
        const distToCircle = Math.sqrt(dxC * dxC + dzC * dzC);
        if (distToCircle > c.radius * 0.72) {
          // Di chuyển quay lại tâm pháp trận ATK
          const toEnemyX = enemyTeam.pos.x - selfTeam.pos.x;
          const toEnemyZ = enemyTeam.pos.z - selfTeam.pos.z;
          const lenE = Math.max(0.001, Math.sqrt(toEnemyX * toEnemyX + toEnemyZ * toEnemyZ));
          const fwdX = toEnemyX / lenE;
          const fwdZ = toEnemyZ / lenE;
          const rightX = -fwdZ;
          const rightZ = fwdX;
          const normCx = dxC / Math.max(0.001, distToCircle);
          const normCz = dzC / Math.max(0.001, distToCircle);
          frame.moveZ = normCx * fwdX + normCz * fwdZ;
          frame.moveX = normCx * rightX + normCz * rightZ;
        } else {
          frame.moveX = this.strafeDir * 0.55;
          frame.moveZ = dist > idealRange + 1.5 && !activeCfg.isRanged ? 0.45 : 0;
        }
      } else {
        // Điều chỉnh khoảng cách chiến đấu chuẩn theo vũ khí cận chiến / tầm xa
        if (dist > idealRange + 0.8) {
          frame.moveZ = 1.0;
          frame.moveX = this.strafeDir * (this.difficulty === 'hard' ? 0.5 : 0.25);
        } else if (dist < idealRange - 1.2 && activeCfg.isRanged) {
          frame.moveZ = -0.85;
          frame.moveX = this.strafeDir * 0.7;
        } else {
          frame.moveZ = dist > idealRange ? 0.25 : -0.15;
          frame.moveX = this.strafeDir * (this.difficulty === 'easy' ? 0.3 : 0.75);
        }
      }

      // Đánh thường khi trong tầm đánh (hoặc khi Fire E đang có kiếm khí tầm xa!)
      const hasFireWaves =
        activeCfg.role === 'dps' &&
        activeCfg.element === 'fire' &&
        selfTeam.buffs.fireBladeCharges > 0;
      const canHit = activeCfg.isRanged || hasFireWaves || dist <= activeCfg.attackRange + 1.3;
      if (canHit && this.attackPauseTimer <= 0) {
        frame.basicAttack = true;
      }
    }
  }

  Game.AI = {
    AIController,
    pickBotLoadout,
  };
})(window);
