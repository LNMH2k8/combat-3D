/**
 * js/config.js
 * Bảng cấu hình trung tâm: Nguyên tố, Vai trò, Thông số kỹ năng, Bảng màu & Hằng số đấu trường.
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  const CONSTANTS = {
    MAX_HP: 10000,
    ARENA_RADIUS: 18.5,
    ARENA_SAFE_RADIUS: 16.8,
    COMBAT_SKILL_RANGE: 42.0,
    PASSIVE_REGEN_INTERVAL: 5.0,
    PASSIVE_REGEN_RATIO: 0.10,
    BOOSTED_REGEN_INTERVAL: 2.0,
    BOOSTED_REGEN_RATIO: 0.15,
    SWITCH_COOLDOWN: 1.0,
    DASH_COOLDOWN: 1.35,
    DASH_DURATION: 0.24,
    DASH_SPEED: 26.0,
    BASE_MOVE_SPEED: 8.6,
    BUFF_CIRCLE_RADIUS: 6.2,
    HITSTOP_HEAVY: 0.032,
  };

  /**
   * Bảng màu chuẩn theo Nguyên Tố (dùng cho cả trang phục 3D, VFX, Floating Text và Vòng tròn Buff ATK Q)
   */
  const ELEMENTS = {
    fire: {
      id: 'fire',
      name: 'Hỏa',
      icon: '🔥',
      colorHex: '#ff4224',
      colorInt: 0xff4224,
      secondaryInt: 0xffa833,
      robePrimary: 0x5c1111,
      robeSecondary: 0x1a0b0d,
      trimColor: 0xffb347,
      circleColor: 0xff2b14, // Đỏ rực
      sky: {
        top: 0x2c0505,
        horizon: 0xb8220c,
        fog: 0x5a1008,
        ambient: 0xff7043,
        dirLight: 0xffaa66,
      },
    },
    water: {
      id: 'water',
      name: 'Thủy',
      icon: '🌊',
      colorHex: '#248cff',
      colorInt: 0x248cff,
      secondaryInt: 0x62f2ff,
      robePrimary: 0x0e2f56,
      robeSecondary: 0x0a1729,
      trimColor: 0x74e5ff,
      circleColor: 0x0d54ff, // Xanh biển đậm
      sky: {
        top: 0x031128,
        horizon: 0x0c4b85,
        fog: 0x07264a,
        ambient: 0x50b8ff,
        dirLight: 0x99e6ff,
      },
    },
    lightning: {
      id: 'lightning',
      name: 'Lôi',
      icon: '⚡',
      colorHex: '#9d6dff',
      colorInt: 0x9d6dff,
      secondaryInt: 0x73e8ff,
      robePrimary: 0x231447,
      robeSecondary: 0x0f0b1e,
      trimColor: 0x9eeeff,
      circleColor: 0x7a42ff, // Xanh tím sấm sét
      sky: {
        top: 0x030208,
        horizon: 0x120c26,
        fog: 0x090614,
        ambient: 0x5e4bb8,
        dirLight: 0x95b8ff,
        stormVortex: true,
      },
    },
    wood: {
      id: 'wood',
      name: 'Mộc',
      icon: '🍃',
      colorHex: '#63f29a',
      colorInt: 0x63f29a,
      secondaryInt: 0xe6fff0,
      robePrimary: 0x12422c,
      robeSecondary: 0x0c2118,
      trimColor: 0xdcfce7,
      circleColor: 0x8dffb8, // Xanh lá pha ánh trắng
      sky: {
        top: 0x061f14,
        horizon: 0x1f6b46,
        fog: 0x0e3b26,
        ambient: 0x78f0a8,
        dirLight: 0xd9ffe8,
      },
    },
    ice: {
      id: 'ice',
      name: 'Băng',
      icon: '❄',
      colorHex: '#a8ecff',
      colorInt: 0xa8ecff,
      secondaryInt: 0xffffff,
      robePrimary: 0x234c66,
      robeSecondary: 0xd6f3ff,
      trimColor: 0xffffff,
      circleColor: 0xdaf6ff, // Trắng tuyền pha xanh biển nhạt
      sky: {
        top: 0x152c40,
        horizon: 0x92cce6,
        fog: 0x5384a1,
        ambient: 0xc2ecff,
        dirLight: 0xffffff,
        snowfall: true,
      },
    },
    geo: {
      id: 'geo',
      name: 'Nham',
      icon: '⛰',
      colorHex: '#e3ad4b',
      colorInt: 0xe3ad4b,
      secondaryInt: 0xffe094,
      robePrimary: 0x4f391b,
      robeSecondary: 0x21180e,
      trimColor: 0xf4c459,
      circleColor: 0xd19c3e, // Vàng nâu ánh đá
      sky: {
        top: 0x1f1407,
        horizon: 0x734b19,
        fog: 0x3b250b,
        ambient: 0xe0aa58,
        dirLight: 0xffd280,
      },
    },
    light: {
      id: 'light',
      name: 'Quang',
      icon: '✦',
      colorHex: '#7efce0',
      colorInt: 0x7efce0,
      secondaryInt: 0xfff3b8,
      robePrimary: 0xdbeee8,
      robeSecondary: 0x1b4542,
      trimColor: 0xf5d67f,
      circleColor: 0x7efce0,
      sky: {
        top: 0x102a30,
        horizon: 0x5cbba8,
        fog: 0x295954,
        ambient: 0xaefce9,
        dirLight: 0xfff8d6,
      },
    },
    buff_atk: {
      id: 'buff_atk',
      name: 'Buff ATK',
      icon: '⚔',
      colorHex: '#ff6e4a',
      colorInt: 0xff6e4a,
      secondaryInt: 0xffd166,
      robePrimary: 0x541825,
      robeSecondary: 0x1d0f18,
      trimColor: 0xf5c869,
      circleColor: 0xff4526,
      sky: null,
    },
    buff_hp: {
      id: 'buff_hp',
      name: 'Buff HP',
      icon: '💧',
      colorHex: '#4be3d8',
      colorInt: 0x4be3d8,
      secondaryInt: 0x8ef5ff,
      robePrimary: 0x113d47,
      robeSecondary: 0x0b1f29,
      trimColor: 0x8ef7ee,
      circleColor: 0x4be3d8,
      sky: null,
    },
  };

  const DEFAULT_SKY = {
    top: 0x081326,
    horizon: 0x24466b,
    fog: 0x122640,
    ambient: 0x8ab8dc,
    dirLight: 0xfff0d4,
  };

  /**
   * 5 Biến thể DPS Chủ Lực (Slot 1)
   */
  const DPS_VARIANTS = {
    fire: {
      key: 'fire',
      role: 'dps',
      element: 'fire',
      title: 'Viêm Hoàng Kiếm Tôn',
      shortLabel: 'Hệ Hỏa',
      weaponType: 'sword',
      weaponName: 'Phần Thiên Hỏa Kiếm',
      baseAtk: 310,
      attackRange: 4.5,
      attackCooldown: 0.44,
      comboLength: 4,
      skillE: {
        name: 'Hỏa Kiếm Khí',
        shortName: 'Kiếm Hỏa',
        symbol: '🔥',
        cooldown: 10,
        duration: 10,
        charges: 5,
        desc: 'Thanh kiếm rực lửa; 5 đòn đánh thường kế tiếp (tối đa 10s) phóng luồng kiếm khí lửa hình bán nguyệt khóa mục tiêu gây sát thương Hỏa lớn.',
      },
      skillQ: {
        name: 'Viêm Ngục Thập Long Lãnh Địa',
        shortName: 'Thập Long',
        symbol: '🐉',
        cooldown: 30,
        desc: 'Lãnh địa Hỏa (khóa cả hai bất động): Mặt đất sụp đổ thành biển nham thạch, địch đứng trên 1 tảng đá nổi. Bản thân bay lên tỏa ánh lửa vàng triệu hồi 10 con rồng lửa lượn quanh rồi tấn công liên hoàn.',
      },
    },
    lightning: {
      key: 'lightning',
      role: 'dps',
      element: 'lightning',
      title: 'Cửu Tiêu Lôi Thương',
      shortLabel: 'Hệ Lôi',
      weaponType: 'spear',
      weaponName: 'Tử Điện Lôi Thương',
      baseAtk: 295,
      attackRange: 5.2,
      attackCooldown: 0.40,
      comboLength: 4,
      skillE: {
        name: 'Lôi Đình Chấn Nhiếp',
        shortName: 'Lôi Chấn',
        symbol: '⚡',
        cooldown: 10,
        duration: 7,
        desc: 'Bùng phát hồ quang điện đánh trúng kẻ địch làm giảm 25% tốc đánh đối thủ trong 5s, đồng thời tăng cân bằng +22% tốc chạy, +25% tốc đánh và +20% sát thương bản thân trong 7s.',
      },
      skillQ: {
        name: 'Thập Thủ Thần Lôi Lãnh Địa',
        shortName: 'Thập Lôi Thủ',
        symbol: '⛈',
        cooldown: 30,
        desc: 'Lãnh địa Lôi (khóa cả hai bất động): Bầu trời & mặt đất tối sầm, triệu hồi 10 bàn tay linh hồn khổng lồ sắc nét từ trên trời liên hoàn đâm giáng xuống nghiền nát kẻ địch.',
      },
    },
    water: {
      key: 'water',
      role: 'dps',
      element: 'water',
      title: 'Thương Hải Song Đao',
      shortLabel: 'Hệ Thủy',
      weaponType: 'dual_blades',
      weaponName: 'Lưu Thủy Song Đao',
      baseAtk: 280,
      attackRange: 4.1,
      attackCooldown: 0.36,
      comboLength: 4,
      skillE: {
        name: 'Tam Lãng Thủy Trảm',
        shortName: 'Sóng Đao',
        symbol: '🌊',
        cooldown: 10,
        desc: 'Bao phủ song đao bằng dòng nước xoáy, tung 3 nhát chém sóng nước khóa mục tiêu gây sát thương và làm chậm kẻ địch 25% trong 3 giây.',
      },
      skillQ: {
        name: 'Thất Sắc Thủy Long Quyển',
        shortName: 'Vòi Rồng',
        symbol: '🌀',
        cooldown: 30,
        desc: 'Lãnh địa Thủy (khóa cả hai bất động): Nước từ trời đổ xuống tạo vòi rồng xoáy tại vị trí địch, triệu hồi Rồng, Rắn và Cá Mập phát sáng 7 sắc cầu vồng bơi quanh vòng xoáy tấn công liên hoàn.',
      },
    },
    wood: {
      key: 'wood',
      role: 'dps',
      element: 'wood',
      title: 'Thanh Mộc Linh Cung',
      shortLabel: 'Hệ Mộc',
      weaponType: 'wood_staff',
      weaponName: 'Trường Cung Pháp Trượng Linh Mộc',
      baseAtk: 270,
      attackRange: 13.5,
      attackCooldown: 0.46,
      comboLength: 3,
      isRanged: true,
      skillE: {
        name: 'Kinh Cức Trói Buộc',
        shortName: 'Dây Leo',
        symbol: '🌿',
        cooldown: 10,
        desc: 'Triệu hồi dây leo gai từ mặt đất trói chân kẻ địch trong 1.5 giây và gây sát thương độc theo thời gian trong 4 giây.',
      },
      skillQ: {
        name: 'Thái Cổ Linh Thụ & Tứ Nhãn',
        shortName: 'Tứ Nhãn',
        symbol: '🌳',
        cooldown: 30,
        desc: 'Lãnh địa Mộc (khóa cả hai bất động): Tạo không gian xanh lục với 1 Đại Cổ Thụ ở giữa sân, xé không gian triệu hồi 4 con mắt lớn động đậy nhìn xuống địch, bắn dây leo trói chặt rồi kích nổ.',
      },
    },
    ice: {
      key: 'ice',
      role: 'dps',
      element: 'ice',
      title: 'Hàn Sương Trọng Kiếm',
      shortLabel: 'Hệ Băng',
      weaponType: 'greatsword',
      weaponName: 'Tuyệt Sương Trọng Kiếm',
      baseAtk: 340,
      attackRange: 4.8,
      attackCooldown: 0.52,
      comboLength: 3,
      skillE: {
        name: 'Ngũ Tinh Băng Tiễn',
        shortName: 'Băng Tinh',
        symbol: '❄',
        cooldown: 10,
        desc: 'Bắn 5 mảnh băng tinh khóa mục tiêu gây sát thương xuyên giáp (ưu thế phá khiên) và giảm tốc độ đánh của kẻ địch 30% trong 4 giây.',
      },
      skillQ: {
        name: 'Tứ Long Thập Tứ Băng Kiếm',
        shortName: 'Băng Kiếm',
        symbol: '🧊',
        cooldown: 30,
        desc: 'Lãnh địa Băng (khóa cả hai bất động): Tỏa ánh sáng trắng triệu hồi 4 đại kiếm đầu rồng trắng tạo lốc bão tuyết cuốn địch lên không trung, sau đó 4 đại kiếm cùng 10 tiểu băng kiếm đồng loạt đâm xuyên.',
      },
    },
  };

  /**
   * Tanker (Slot 2 — Mặc định Hệ Nham)
   */
  const TANK_CONFIG = {
    key: 'geo',
    role: 'tank',
    element: 'geo',
    title: 'Bàn Thạch Chiến Tôn',
    shortLabel: 'Hệ Nham',
    weaponType: 'hammer',
    weaponName: 'Khai Sơn Chiến Chùy',
    baseAtk: 220,
    attackRange: 4.4,
    attackCooldown: 0.58,
    comboLength: 3,
    skillE: {
      name: 'Bàn Thạch Thần Thuẫn',
      shortName: 'Khiên Nham',
      symbol: '🛡',
      cooldown: 10,
      duration: 10,
      desc: 'Đập búa xuống đất tạo Khiên Nham hình khối đa giác vàng phát sáng hấp thụ 50% HP hiện tại (tối đa 10s, duy trì khi đổi nhân vật).',
    },
    skillQ: {
      name: 'Thiên Tinh Giáng Thế',
      shortName: 'Thiên Thạch',
      symbol: '☄',
      cooldown: 20,
      desc: 'Vung búa triệu hồi thiên thạch khổng lồ giáng xuống vị trí kẻ địch, gây sát thương Nham và hóa đá khống chế hoàn toàn trong 2 giây.',
    },
  };

  /**
   * 2 Nhánh Buff (Slot 3)
   */
  const BUFF_VARIANTS = {
    buff_atk: {
      key: 'buff_atk',
      role: 'buff',
      element: 'buff_atk',
      title: 'Chiến Thần Pháp Sư',
      shortLabel: 'Buff ATK',
      weaponType: 'tome',
      weaponName: 'Liệt Diễm Pháp Điển',
      baseAtk: 175,
      attackRange: 12.5,
      attackCooldown: 0.48,
      comboLength: 3,
      isRanged: true,
      skillE: {
        name: 'Cuồng Chiến Xích Quang',
        shortName: 'Tăng Tốc',
        symbol: '🔥',
        cooldown: 10,
        duration: 8,
        desc: 'Tăng +35% tốc độ đánh cho DPS trong 8s. Khi kích hoạt, toàn thân DPS phát sáng đỏ rực kèm đốm lửa bay quanh người.',
      },
      skillQ: {
        name: 'Ngũ Hành Tăng Công Trận',
        shortName: 'Trận ATK',
        symbol: '☸',
        cooldown: 20,
        duration: 10,
        desc: 'Tạo pháp trận vòng tròn xoay lớn trên mặt đất 10s (+45% ATK khi đứng trong vòng). Màu sắc pháp trận tự động đổi theo hệ của DPS.',
      },
    },
    buff_hp: {
      key: 'buff_hp',
      role: 'buff',
      element: 'buff_hp',
      title: 'Thủy Linh Quân Sư',
      shortLabel: 'Buff HP',
      weaponType: 'tome',
      weaponName: 'Tịnh Thủy Bảo Điển',
      baseAtk: 170,
      attackRange: 12.5,
      attackCooldown: 0.48,
      comboLength: 3,
      isRanged: true,
      skillE: {
        name: 'Sinh Tức Lưu Chuyển',
        shortName: 'Hồi Nhanh',
        symbol: '💚',
        cooldown: 10,
        duration: 5,
        desc: 'Cường hóa nội tại hồi máu trong 5s: rút ngắn chu kỳ từ 5s xuống 2s và tăng lượng hồi mỗi nhịp lên 15% HP đã mất.',
      },
      skillQ: {
        name: 'Tứ Châu Hoàn Nguyên',
        shortName: 'Tứ Thủy Châu',
        symbol: '🫧',
        cooldown: 20,
        duration: 12,
        desc: 'Triệu hồi 4 quả cầu nước xoay sau lưng nhân vật đứng sân trong 12s. 5% tổng sát thương nhận vào được chuyển hóa ngược thành hồi phục HP.',
      },
    },
  };

  /**
   * Heal (Slot 4 — Mặc định Hệ Quang / Thánh Dược)
   */
  const HEAL_CONFIG = {
    key: 'light',
    role: 'heal',
    element: 'light',
    title: 'Thánh Dược Tiên Y',
    shortLabel: 'Quang / Dược',
    weaponType: 'tome',
    weaponName: 'Thánh Dược Quang Điển',
    baseAtk: 165,
    attackRange: 12.5,
    attackCooldown: 0.50,
    comboLength: 3,
    isRanged: true,
    skillE: {
      name: 'Thanh Quang Diệu Thủ',
      shortName: 'Hồi 30%',
      symbol: '✚',
      cooldown: 10,
      desc: 'Lập tức hồi 30% HP tối đa (3.000 HP) cho thanh máu chung kèm luồng ánh sáng xanh ngọc bùng nổ quanh thân.',
    },
    skillQ: {
      name: 'Cửu Thiên Thánh Quang Trụ',
      shortName: 'Thánh Trụ',
      symbol: '✨',
      cooldown: 20,
      duration: 4,
      desc: 'Tung sách ma pháp mở rộng xoay giữa không trung, triệu hồi cột ánh sáng phủ toàn lôi đài hồi 10% HP mỗi 0.5 giây trong 4 giây.',
    },
  };

  const DIFFICULTY_INFO = {
    easy: {
      id: 'easy',
      label: 'Dễ',
      desc: 'Phản ứng chậm, chủ yếu đánh thường và ít đổi tướng.',
    },
    medium: {
      id: 'medium',
      label: 'Trung Bình',
      desc: 'Tự bật Khiên dưới 70% HP, đổi Heal dưới 45% HP và biết mở Buff.',
    },
    hard: {
      id: 'hard',
      label: 'Khó',
      desc: 'Né đòn chủ động, xoay chuỗi Buff -> DPS -> Tank ngắt chiêu -> Heal tối ưu.',
    },
  };

  /**
   * Tạo danh sách 4 cấu hình nhân vật hoàn chỉnh từ loadout đã chọn
   */
  function buildTeamRoster(dpsElementKey, buffBranchKey) {
    const dps = DPS_VARIANTS[dpsElementKey] || DPS_VARIANTS.fire;
    const buff = BUFF_VARIANTS[buffBranchKey] || BUFF_VARIANTS.buff_atk;
    return [dps, TANK_CONFIG, buff, HEAL_CONFIG];
  }

  Game.Config = {
    CONSTANTS,
    ELEMENTS,
    DEFAULT_SKY,
    DPS_VARIANTS,
    TANK_CONFIG,
    BUFF_VARIANTS,
    HEAL_CONFIG,
    DIFFICULTY_INFO,
    buildTeamRoster,
  };
})(window);
