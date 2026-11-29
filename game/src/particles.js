// Everything that sparkles: drifting gold-dust motes over the isles, chips thrown out when a block
// breaks, the glints around a shard, the burst when one is collected, the ring a flip throws and the
// confetti flurry that celebrates a finished run. All of it lives in a handful of pooled point clouds,
// so no particle allocates geometry during play.
import * as THREE from 'three';
import { GRAVITY_DOWN, WORLD } from './config.js';

const MAX_SPARKS = 620;
const MAX_CONFETTI = 200;
const MAX_MOTES = 96;

/** A pool of billboarded point particles with per-particle colour, life, drag and size. */
class PointPool {
  constructor(scene, { texture, size, blending, max, opacity = 1 }) {
    this.max = max;
    this.items = [];
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));
    geometry.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture },
        opacity: { value: opacity },
        baseSize: { value: size },
        fogColor: { value: new THREE.Color(0xd6ecfb) },
        fogNear: { value: 150 },
        fogFar: { value: 400 },
      },
      vertexShader: `
        attribute float size;
        uniform float baseSize;
        varying vec3 vColor;
        varying float vFogDepth;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vFogDepth = -mv.z;
          gl_PointSize = baseSize * size * (320.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D map;
        uniform float opacity;
        uniform vec3 fogColor;
        uniform float fogNear;
        uniform float fogFar;
        varying vec3 vColor;
        varying float vFogDepth;
        void main() {
          vec4 tex = texture2D(map, gl_PointCoord);
          if (tex.a < 0.02) discard;
          float fog = smoothstep(fogNear, fogFar, vFogDepth);
          vec3 col = mix(vColor * tex.rgb, fogColor, fog * 0.8);
          gl_FragColor = vec4(col, tex.a * opacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending,
      vertexColors: true,
    });
    this.material = material;
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  /** Throw one particle: position, velocity, life in seconds, colour and how gravity pulls it. */
  spawn(x, y, z, vx, vy, vz, life, color, gravity = 1, drag = 1.6, size = 1) {
    // The pool is fixed size: the oldest particle makes way for a new one.
    if (this.items.length >= this.max) this.items.shift();
    this.items.push({
      x, y, z, vx, vy, vz, life, ttl: life, gravity, drag, size,
      r: color.r, g: color.g, b: color.b,
    });
  }

  /** Move every particle, fade the dying ones out and rewrite the buffers. */
  update(dt, gravitySign = 1) {
    const alive = [];
    for (const p of this.items) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * gravitySign * 8.5 * dt;
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy *= Math.max(0, 1 - p.drag * 0.55 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      alive.push(p);
    }
    this.items = alive;
    const count = Math.min(alive.length, this.max);
    for (let i = 0; i < count; i += 1) {
      const p = alive[i];
      // A short fade at the end of a particle's life, so nothing blinks out of existence.
      const fade = Math.min(1, p.life / Math.min(0.45, p.ttl));
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.r * fade;
      this.colors[i * 3 + 1] = p.g * fade;
      this.colors[i * 3 + 2] = p.b * fade;
      this.sizes[i] = p.size;
    }
    const geo = this.points.geometry;
    geo.setDrawRange(0, count);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.attributes.size.needsUpdate = true;
  }
}

/** A pool of drifting gold-dust motes that wrap around the isles, never dying. */
class MoteField {
  constructor(scene, texture) {
    this.items = [];
    this.positions = new Float32Array(MAX_MOTES * 3);
    this.colors = new Float32Array(MAX_MOTES * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.4,
      map: texture,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      sizeAttenuation: true,
      opacity: 0.85,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this.geometry = geometry;

    // A small generator of its own, so the motes are the same on every load.
    let state = 24681357;
    const rand = () => {
      state = (Math.imul(state ^ (state >>> 13), 1103515245) + 12345) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < MAX_MOTES; i += 1) {
      this.items.push({
        x: WORLD.CX + (rand() - 0.5) * 96,
        y: 20 + rand() * 62,
        z: WORLD.CZ + (rand() - 0.5) * 96,
        vy: 0.25 + rand() * 0.7,
        phase: rand() * Math.PI * 2,
        speed: 0.25 + rand() * 0.5,
        warm: rand(),
      });
    }
  }

  update(dt, time) {
    for (let i = 0; i < this.items.length; i += 1) {
      const m = this.items[i];
      m.y += m.vy * dt;
      m.x += Math.sin(time * m.speed + m.phase) * dt * 0.8;
      m.z += Math.cos(time * m.speed * 0.8 + m.phase) * dt * 0.8;
      // A mote that drifts off the top comes back in low, somewhere else on the isle.
      if (m.y > 88) {
        m.y = 16;
        m.x = WORLD.CX + Math.sin(m.phase * 7.3) * 44;
        m.z = WORLD.CZ + Math.cos(m.phase * 5.1) * 44;
      }
      this.positions[i * 3] = m.x;
      this.positions[i * 3 + 1] = m.y;
      this.positions[i * 3 + 2] = m.z;
      const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.1 + m.phase * 3));
      const warm = m.warm > 0.55;
      this.colors[i * 3] = (warm ? 1.0 : 0.62) * twinkle * 0.72;
      this.colors[i * 3 + 1] = (warm ? 0.86 : 0.96) * twinkle * 0.72;
      this.colors[i * 3 + 2] = (warm ? 0.55 : 1.0) * twinkle * 0.72;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }
}

/** The effects system: sparks, glints, confetti, motes and the shard light shafts. */
export class Particles {
  constructor(scene, textures) {
    this.sparks = new PointPool(scene, {
      texture: textures.mote,
      size: 0.26,
      blending: THREE.AdditiveBlending,
      max: MAX_SPARKS,
      opacity: 0.95,
    });
    this.glints = new PointPool(scene, {
      texture: textures.spark,
      size: 0.4,
      blending: THREE.AdditiveBlending,
      max: MAX_SPARKS,
    });
    this.confetti = new PointPool(scene, {
      texture: textures.confetti,
      size: 0.34,
      blending: THREE.NormalBlending,
      max: MAX_CONFETTI,
    });
    this.motes = new MoteField(scene, textures.mote);
    this.beams = [];
    this.gravitySign = GRAVITY_DOWN;
    this.palette = [
      new THREE.Color('#ffd479'),
      new THREE.Color('#7df4ff'),
      new THREE.Color('#ff8fa8'),
      new THREE.Color('#a8ffcf'),
      new THREE.Color('#c1a8ff'),
      new THREE.Color('#ffffff'),
    ];
  }

  /** Register a light shaft sprite so it can pulse with the rest. */
  addBeam(sprite) {
    this.beams.push({ sprite, phase: Math.random() * Math.PI * 2 });
  }

  /** Chips of block colour thrown from a broken block. */
  blockBurst(x, y, z, color) {
    const c = new THREE.Color(color);
    for (let i = 0; i < 16; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.4 + Math.random() * 3.2;
      this.sparks.spawn(
        x + (Math.random() - 0.5) * 0.8,
        y + (Math.random() - 0.5) * 0.8,
        z + (Math.random() - 0.5) * 0.8,
        Math.cos(a) * s, 1.2 + Math.random() * 3, Math.sin(a) * s,
        0.5 + Math.random() * 0.5, c, 0.9, 2.2, 0.7 + Math.random() * 0.7,
      );
    }
    for (let i = 0; i < 4; i += 1) {
      this.glints.spawn(
        x, y, z,
        (Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2,
        0.3, new THREE.Color('#ffffff'), 0.2, 3, 0.5,
      );
    }
  }

  /** A puff of dust where a block was placed, or where a boot lands. */
  placePuff(x, y, z, strength = 7) {
    const c = new THREE.Color('#f6f2e2');
    for (let i = 0; i < strength; i += 1) {
      this.glints.spawn(
        x + (Math.random() - 0.5) * 0.9,
        y + (Math.random() - 0.5) * 0.4,
        z + (Math.random() - 0.5) * 0.9,
        (Math.random() - 0.5) * 2.2, Math.random() * 1.4, (Math.random() - 0.5) * 2.2,
        0.3, c, 0.08, 3.2, 0.5,
      );
    }
  }

  /** The ring of light when a shard is taken. */
  crystalBurst(x, y, z) {
    const cyan = new THREE.Color('#8ff7ff');
    const gold = new THREE.Color('#ffe6a2');
    for (let i = 0; i < 50; i += 1) {
      const a = (i / 50) * Math.PI * 2 + Math.random() * 0.2;
      const s = 2.6 + Math.random() * 5;
      this.sparks.spawn(
        x, y, z,
        Math.cos(a) * s, (Math.random() - 0.25) * 4, Math.sin(a) * s,
        0.9 + Math.random() * 0.6, i % 3 === 0 ? gold : cyan, 0.06, 1.5, 1,
      );
    }
    for (let i = 0; i < 22; i += 1) {
      this.glints.spawn(
        x, y, z,
        (Math.random() - 0.5) * 6, (Math.random() - 0.2) * 6, (Math.random() - 0.5) * 6,
        0.7 + Math.random() * 0.5, cyan, 0.02, 1.9, 0.85,
      );
    }
  }

  /** A quiet glint orbiting a shard that is still waiting. */
  crystalIdle(x, y, z) {
    if (Math.random() > 0.55) return;
    const a = Math.random() * Math.PI * 2;
    const r = 0.9 + Math.random() * 0.6;
    this.glints.spawn(
      x + Math.cos(a) * r,
      y - 0.6 + Math.random() * 1.6,
      z + Math.sin(a) * r,
      -Math.sin(a) * 0.5, 0.4 + Math.random() * 0.6, Math.cos(a) * 0.5,
      0.9, new THREE.Color('#bffaff'), 0.02, 0.6, 0.45,
    );
  }

  /** Sparks thrown by a gravity flip, in a ring around the player. */
  flipBurst(x, y, z, gravitySign) {
    const c = new THREE.Color(gravitySign > 0 ? '#ffcf8a' : '#9ef4ff');
    for (let i = 0; i < 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      this.sparks.spawn(
        x, y, z,
        Math.cos(a) * 5.2, (Math.random() - 0.4) * 2.4, Math.sin(a) * 5.2,
        0.5 + Math.random() * 0.3, c, 0.05, 2.4, 0.8,
      );
    }
  }

  /** A low ring of light where a flip pad fires. */
  padBurst(x, y, z, up) {
    const c = new THREE.Color(up ? '#9ef4ff' : '#ffcf8a');
    for (let i = 0; i < 22; i += 1) {
      const a = (i / 22) * Math.PI * 2;
      this.glints.spawn(
        x + Math.cos(a) * 1.1,
        y + 0.15,
        z + Math.sin(a) * 1.1,
        Math.cos(a) * 2.4, (up ? 1 : -1) * (2.2 + Math.random()), Math.sin(a) * 2.4,
        0.6 + Math.random() * 0.35, c, 0.04, 1.8, 0.7,
      );
    }
  }

  /** The win flurry: a curtain of confetti falling around the camera. */
  celebrate(origin) {
    for (let i = 0; i < MAX_CONFETTI; i += 1) {
      const c = this.palette[i % this.palette.length];
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 9;
      this.confetti.spawn(
        origin.x + Math.cos(a) * r,
        origin.y + 6 + Math.random() * 5,
        origin.z + Math.sin(a) * r,
        (Math.random() - 0.5) * 1.8,
        -1 - Math.random() * 1.6,
        (Math.random() - 0.5) * 1.8,
        4 + Math.random() * 2.5, c, 0.05, 0.35, 0.5 + Math.random() * 0.5,
      );
    }
  }

  /** Keep a steady drizzle of confetti going while the win screen is up. */
  confettiTrickle(origin, dt) {
    if (Math.random() > dt * 10) return;
    const c = this.palette[Math.floor(Math.random() * this.palette.length)];
    const a = Math.random() * Math.PI * 2;
    const r = 2 + Math.random() * 8;
    this.confetti.spawn(
      origin.x + Math.cos(a) * r,
      origin.y + 8 + Math.random() * 4,
      origin.z + Math.sin(a) * r,
      (Math.random() - 0.5) * 1.4,
      -1.2 - Math.random(),
      (Math.random() - 0.5) * 1.4,
      4.5 + Math.random() * 2, c, 0.05, 0.4, 0.45 + Math.random() * 0.45,
    );
  }

  /** Advance every pool and the beams; the gravity sign decides which way debris falls. */
  update(dt, time) {
    this.sparks.update(dt, this.gravitySign);
    this.glints.update(dt, this.gravitySign * 0.2);
    this.confetti.update(dt, this.gravitySign);
    this.motes.update(dt, time);
    for (const { sprite, phase } of this.beams) {
      const pulse = 0.55 + 0.45 * Math.sin(time * 2.2 + phase);
      sprite.material.opacity = 0.16 + pulse * 0.2;
    }
  }

  /** Drop every live particle at once (used when a stage resets the scene). */
  clear() {
    this.sparks.items.length = 0;
    this.glints.items.length = 0;
    this.confetti.items.length = 0;
  }
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
