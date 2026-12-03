/** 房间状态机：anchor / viewer / monitor，心跳与空闲回收。 */

const { config } = require('./config');
const { log } = require('./logger');

class Room {
  constructor(roomId) {
    this.roomId = roomId;
    this.createdAt = Date.now();
    this.peers = new Map(); // uid -> { ws, role, joinedAt, lastSeen }
    this.peakViewers = 0;
  }

  add(uid, ws, role) {
    if (this.peers.has(uid)) {
      const old = this.peers.get(uid);
      try {
        old.ws.close(4001, 'duplicate connection');
      } catch (e) {
        /* ignore */
      }
    }
    this.peers.set(uid, { ws, role, joinedAt: Date.now(), lastSeen: Date.now() });
    const viewers = this.viewerCount();
    this.peakViewers = Math.max(this.peakViewers, viewers);
    return this.peers.get(uid);
  }

  remove(uid) {
    this.peers.delete(uid);
  }

  viewerCount() {
    return Array.from(this.peers.values()).filter((p) => p.role === 'viewer').length;
  }

  anchor() {
    return Array.from(this.peers.values()).find((p) => p.role === 'anchor');
  }

  isIdle(now) {
    return this.peers.size === 0 && now - this.createdAt > config.idleRoomMs;
  }

  broadcast(payload, exceptUid) {
    const text = JSON.stringify(payload);
    this.peers.forEach((peer, uid) => {
      if (uid === exceptUid) return;
      if (peer.ws.readyState === 1) peer.ws.send(text);
    });
  }

  sendTo(uid, payload) {
    const peer = this.peers.get(uid);
    if (peer && peer.ws.readyState === 1) peer.ws.send(JSON.stringify(payload));
  }
}

class RoomStore {
  constructor() {
    this.rooms = new Map();
    this.startSweeper();
  }

  startSweeper() {
    this.sweeper = setInterval(() => {
      const now = Date.now();
      for (const [id, room] of this.rooms.entries()) {
        if (room.isIdle(now)) {
          this.rooms.delete(id);
          log('info', 'room_reaped', { roomId: id, peakViewers: room.peakViewers });
        }
      }
    }, 60000);
    this.sweeper.unref();
  }

  ensure(roomId) {
    if (this.rooms.size >= config.maxRooms && !this.rooms.has(roomId)) {
      return null;
    }
    if (!this.rooms.has(roomId)) this.rooms.set(roomId, new Room(roomId));
    return this.rooms.get(roomId);
  }

  get(roomId) {
    return this.rooms.get(roomId) || null;
  }

  join(roomId, uid, ws, role) {
    const room = this.ensure(roomId);
    if (!room) return { error: 'ROOM_CAPACITY' };
    if (role === 'viewer' && room.viewerCount() >= config.maxViewersPerRoom) return { error: 'ROOM_FULL' };
    if (role === 'anchor' && room.anchor()) return { error: 'ANCHOR_EXISTS' };
    room.add(uid, ws, role);
    return { room };
  }

  stats() {
    let peers = 0;
    let viewers = 0;
    for (const room of this.rooms.values()) {
      peers += room.peers.size;
      viewers += room.viewerCount();
    }
    return { rooms: this.rooms.size, peers, viewers };
  }
}

module.exports = { Room, RoomStore };
