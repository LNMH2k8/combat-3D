/**
 * js/network.js
 * Hệ thống chơi PvP Online 1v1 trực tiếp qua ID Phòng (Serverless WebRTC P2P qua PeerJS).
 * Chạy 100% trên GitHub Pages tĩnh không cần thuê server backend riêng!
 *
 * Giao thức bản tin JSON:
 * - HELLO          : Bắt tay khi kết nối thành công
 * - LOADOUT_READY  : Gửi đội hình 4 nhân vật (dpsElement, buffBranch) & trạng thái sẵn sàng
 * - MATCH_START    : Chủ phòng phát lệnh vào trận đồng bộ cho cả 2 máy
 * - INPUT          : Khách gửi InputFrame (WASD, Dash, Basic, E, Q, Switch 1-4) tới Chủ phòng
 * - ACTION_EVENT   : Chủ phòng báo chiêu vừa thi triển thành công để Khách phát đúng VFX/Âm thanh/Lãnh Địa
 * - STATE_SYNC     : Chủ phòng đồng bộ vị trí, HP, Khiên, Buff/Debuff, CD ~20 lần/giây
 * - PING / PONG    : Đo độ trễ mạng (ms)
 * - REMATCH_REQ    : Đề nghị đấu lại ngay trong cùng phòng
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  const PEER_PREFIX = 'cuuthien-pvp-v1-';
  const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function generateRoomId(length) {
    const n = length || 6;
    let out = '';
    for (let i = 0; i < n; i++) {
      out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
    }
    return out;
  }

  function sanitizeRoomId(raw) {
    if (!raw) return '';
    // Hỗ trợ dán cả link mời ?room=XXXXXX hoặc mã phòng trực tiếp
    const match = String(raw).match(/[?&]room=([A-Za-z0-9]+)/i);
    const code = match ? match[1] : String(raw);
    return code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  class PvPNetworkManager {
    constructor(handlers) {
      this.handlers = handlers || {};
      this.peer = null;
      this.conn = null;
      this.role = null; // 'host' | 'guest' | null
      this.roomId = '';
      this.connected = false;
      this.pingMs = 0;
      this._pingInterval = null;
      this._connectTimeout = null;
    }

    isActive() {
      return this.connected && !!this.conn && this.conn.open;
    }

    isHost() {
      return this.role === 'host';
    }

    isGuest() {
      return this.role === 'guest';
    }

    _emit(name, payload) {
      const fn = this.handlers[name];
      if (typeof fn === 'function') fn(payload);
    }

    _ensurePeerLib() {
      if (typeof global.Peer === 'undefined') {
        this._emit('onError', 'Chưa tải được thư viện WebRTC (PeerJS). Vui lòng kiểm tra kết nối mạng rồi tải lại trang.');
        return false;
      }
      return true;
    }

    _peerOptions() {
      return {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' },
          ],
        },
      };
    }

    /**
     * CHỦ PHÒNG: Tạo phòng mới với ID 6 ký tự và chờ đối thủ kết nối
     */
    createRoom() {
      if (!this._ensurePeerLib()) return;
      this.disconnect(true);

      this.role = 'host';
      this.roomId = generateRoomId(6);
      const peerId = PEER_PREFIX + this.roomId;

      this._emit('onStatus', 'Đang khởi tạo phòng trên máy chủ tín hiệu...');

      try {
        this.peer = new global.Peer(peerId, this._peerOptions());
      } catch (err) {
        this._emit('onError', 'Không thể khởi tạo phòng: ' + (err && err.message ? err.message : err));
        return;
      }

      this.peer.on('open', () => {
        this._emit('onRoomCreated', {
          roomId: this.roomId,
          inviteUrl: this.getInviteUrl(),
        });
        this._emit('onStatus', 'Phòng đã mở! Gửi mã ID cho bạn bè để vào chiến đấu.');
      });

      this.peer.on('connection', (incomingConn) => {
        // Chỉ cho phép 1 đối thủ trong trận 1v1
        if (this.conn && this.conn.open) {
          incomingConn.on('open', () => {
            incomingConn.send({ type: 'ROOM_FULL' });
            setTimeout(() => incomingConn.close(), 120);
          });
          return;
        }
        this._bindConnection(incomingConn);
      });

      this.peer.on('error', (err) => {
        const type = err && err.type ? err.type : '';
        if (type === 'unavailable-id') {
          // Trùng ID hiếm gặp -> tự tạo mã khác ngay
          this.createRoom();
          return;
        }
        this._emit('onError', 'Lỗi kết nối phòng (' + (type || 'network') + '). Vui lòng thử lại.');
      });
    }

    /**
     * KHÁCH: Kết nối vào phòng đã có bằng mã ID 6 ký tự
     */
    joinRoom(rawId) {
      if (!this._ensurePeerLib()) return;
      const cleanId = sanitizeRoomId(rawId);
      if (cleanId.length < 4) {
        this._emit('onError', 'Vui lòng nhập đúng mã ID phòng (6 ký tự).');
        return;
      }

      this.disconnect(true);
      this.role = 'guest';
      this.roomId = cleanId;
      const hostPeerId = PEER_PREFIX + cleanId;

      this._emit('onStatus', 'Đang tìm và kết nối tới phòng ' + cleanId + '...');

      try {
        this.peer = new global.Peer(undefined, this._peerOptions());
      } catch (err) {
        this._emit('onError', 'Không thể mở kết nối WebRTC: ' + (err && err.message ? err.message : err));
        return;
      }

      clearTimeout(this._connectTimeout);
      this._connectTimeout = setTimeout(() => {
        if (!this.connected) {
          this.disconnect(true);
          this._emit('onError', 'Quá thời gian chờ kết nối. Hãy kiểm tra lại mã ID phòng hoặc đảm bảo Chủ phòng đang mở.');
        }
      }, 12000);

      this.peer.on('open', () => {
        const conn = this.peer.connect(hostPeerId, { reliable: true });
        this._bindConnection(conn);
      });

      this.peer.on('error', (err) => {
        clearTimeout(this._connectTimeout);
        const type = err && err.type ? err.type : '';
        if (type === 'peer-unavailable') {
          this._emit('onError', 'Không tìm thấy phòng "' + cleanId + '". Vui lòng kiểm tra lại mã ID.');
        } else {
          this._emit('onError', 'Không thể vào phòng (' + (type || 'network') + ').');
        }
        this.disconnect(true);
      });
    }

    _bindConnection(conn) {
      this.conn = conn;

      conn.on('open', () => {
        clearTimeout(this._connectTimeout);
        this.connected = true;
        this.send({ type: 'HELLO', role: this.role, roomId: this.roomId });
        this._startPingLoop();
        this._emit('onConnected', {
          role: this.role,
          roomId: this.roomId,
        });
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ROOM_FULL') {
          this._emit('onError', 'Phòng này đã đủ 2 người chơi.');
          this.disconnect(true);
          return;
        }
        if (msg.type === 'PING') {
          this.send({ type: 'PONG', ts: msg.ts });
          return;
        }
        if (msg.type === 'PONG' && typeof msg.ts === 'number') {
          this.pingMs = Math.max(1, Math.round(Date.now() - msg.ts));
          this._emit('onPing', this.pingMs);
          return;
        }
        this._emit('onMessage', msg);
      });

      conn.on('close', () => {
        const wasConnected = this.connected;
        this.connected = false;
        this._stopPingLoop();
        if (wasConnected) {
          this._emit('onDisconnected', 'Đối thủ đã rời phòng hoặc mất kết nối.');
        }
      });

      conn.on('error', () => {
        if (this.connected) {
          this.connected = false;
          this._stopPingLoop();
          this._emit('onDisconnected', 'Kết nối P2P bị gián đoạn.');
        }
      });
    }

    _startPingLoop() {
      this._stopPingLoop();
      this._pingInterval = setInterval(() => {
        if (this.isActive()) {
          this.send({ type: 'PING', ts: Date.now() });
        }
      }, 2000);
    }

    _stopPingLoop() {
      if (this._pingInterval) {
        clearInterval(this._pingInterval);
        this._pingInterval = null;
      }
    }

    send(msg) {
      if (this.conn && this.conn.open) {
        try {
          this.conn.send(msg);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }

    getInviteUrl() {
      try {
        const url = new URL(global.location.href);
        url.searchParams.set('room', this.roomId);
        return url.toString();
      } catch {
        return '?room=' + this.roomId;
      }
    }

    disconnect(silent) {
      clearTimeout(this._connectTimeout);
      this._stopPingLoop();
      const wasConnected = this.connected;
      this.connected = false;
      if (this.conn) {
        try {
          this.conn.close();
        } catch {}
        this.conn = null;
      }
      if (this.peer) {
        try {
          this.peer.destroy();
        } catch {}
        this.peer = null;
      }
      this.role = null;
      this.roomId = '';
      this.pingMs = 0;
      if (!silent && wasConnected) {
        this._emit('onDisconnected', 'Đã rời khỏi phòng PvP.');
      }
    }
  }

  Game.Network = {
    PvPNetworkManager,
    sanitizeRoomId,
  };
})(window);
