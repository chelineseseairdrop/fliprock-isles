// The world's air: golden dust motes drifting up toward the sky isle, short additive bursts when a
// block breaks or is placed, crystal sparkles, and the confetti that falls at the win. All of it is
// THREE.Points and hand-written physics, with no particle library.
import * as THREE from 'three';

const PARTICLE_VERTEX = `
  attribute float size;
  varying vec3 vColor;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (320.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const PARTICLE_FRAGMENT = `
  uniform sampler2D map;
  uniform float opacity;
  varying vec3 vColor;
  void main() {
    vec4 tex = texture2D(map, gl_PointCoord);
    gl_FragColor = vec4(vColor, 1.0) * tex * opacity;
  }
`;

/** A points cloud with per-particle size and colour, drawn additively. */
function makeCloud(count, map, opacity) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  positions.fill(-9999);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, opacity: { value: opacity } },
    vertexShader: PARTICLE_VERTEX,
    fragmentShader: PARTICLE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, geometry, positions, colors, sizes };
}

/** Golden motes that rise from the meadow toward the upside-down island, wrapping around when they pass it. */
export class DustMotes {
  constructor(scene, texture, seed) {
    this.count = 460;
    this.low = 6;
    this.high = 78;
    this.cloud = makeCloud(this.count, texture, 0.55);
    this.items = [];
    let state = (seed * 2654435761) >>> 0;
    const rand = () => {
      state = (Math.imul(state ^ (state >>> 15), 2246822507) + 0x6d2b79f5) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < this.count; i += 1) {
      const item = {
        x: 18 + rand() * 76,
        y: this.low + rand() * (this.high - this.low),
        z: 18 + rand() * 76,
        speed: 0.5 + rand() * 1.5,
        phase: rand() * Math.PI * 2,
        drift: 0.3 + rand() * 0.9,
        size: 0.55 + rand() * 0.9,
      };
      this.items.push(item);
      this.cloud.sizes[i] = item.size;
      const warm = 0.85 + rand() * 0.35;
      this.cloud.colors[i * 3] = warm;
      this.cloud.colors[i * 3 + 1] = warm * 0.86;
      this.cloud.colors[i * 3 + 2] = warm * 0.55;
      this.cloud.positions[i * 3] = item.x;
      this.cloud.positions[i * 3 + 1] = item.y;
      this.cloud.positions[i * 3 + 2] = item.z;
    }
    this.cloud.geometry.attributes.size.needsUpdate = true;
    scene.add(this.cloud.points);
  }

  update(dt, time) {
    const { items, cloud } = this;
    const spread = this.high - this.low;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      item.y += item.speed * dt;
      if (item.y > this.high) item.y -= spread;
      cloud.positions[i * 3] = item.x + Math.sin(time * 0.35 + item.phase) * item.drift;
      cloud.positions[i * 3 + 1] = item.y;
      cloud.positions[i * 3 + 2] = item.z + Math.cos(time * 0.28 + item.phase) * item.drift;
    }
    cloud.geometry.attributes.position.needsUpdate = true;
  }
}

/** A pool of short additive bursts (block break, place, pickup, sparkle). */
export class BurstPool {
  constructor(scene, texture) {
    this.capacity = 600;
    this.cursor = 0;
    this.cloud = makeCloud(this.capacity, texture, 0.9);
    this.parts = new Array(this.capacity);
    for (let i = 0; i < this.capacity; i += 1) {
      this.parts[i] = { life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, size: 1 };
    }
    scene.add(this.cloud.points);
  }

  /** Throw `count` particles out of a point, tinted `color` (a hex number), with a little upward bias. */
  emit(x, y, z, color, count = 14, speed = 3.4, life = 0.75, size = 1.0) {
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    for (let i = 0; i < count; i += 1) {
      const index = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const part = this.parts[index];
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const magnitude = speed * (0.35 + Math.random() * 0.9);
      part.vx = Math.sin(phi) * Math.cos(theta) * magnitude;
      part.vy = Math.cos(phi) * magnitude + speed * 0.35;
      part.vz = Math.sin(phi) * Math.sin(theta) * magnitude;
      part.life = life * (0.6 + Math.random() * 0.7);
      part.maxLife = part.life;
      part.r = r;
      part.g = g;
      part.b = b;
      part.size = size * (0.6 + Math.random() * 0.9);
      const at = index * 3;
      this.cloud.positions[at] = x + (Math.random() - 0.5) * 0.4;
      this.cloud.positions[at + 1] = y + (Math.random() - 0.5) * 0.4;
      this.cloud.positions[at + 2] = z + (Math.random() - 0.5) * 0.4;
      this.cloud.colors[at] = r;
      this.cloud.colors[at + 1] = g;
      this.cloud.colors[at + 2] = b;
      this.cloud.sizes[index] = part.size;
    }
    this.cloud.geometry.attributes.color.needsUpdate = true;
    this.cloud.geometry.attributes.size.needsUpdate = true;
  }

  /** Float every live particle, pulling it the way gravity points when `gravitySign` is flipped. */
  update(dt, gravitySign) {
    const { parts, cloud } = this;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (part.life <= 0) continue;
      part.life -= dt;
      const at = i * 3;
      if (part.life <= 0) {
        cloud.positions[at + 1] = -9999;
        cloud.colors[at] = 0;
        cloud.colors[at + 1] = 0;
        cloud.colors[at + 2] = 0;
        continue;
      }
      part.vy -= 9.5 * gravitySign * dt;
      cloud.positions[at] += part.vx * dt;
      cloud.positions[at + 1] += part.vy * dt;
      cloud.positions[at + 2] += part.vz * dt;
      const fade = Math.min(1, part.life / (part.maxLife * 0.55));
      cloud.colors[at] = part.r * fade;
      cloud.colors[at + 1] = part.g * fade;
      cloud.colors[at + 2] = part.b * fade;
    }
    cloud.geometry.attributes.position.needsUpdate = true;
    cloud.geometry.attributes.color.needsUpdate = true;
  }
}

/** Slow, colourful paper confetti for the win. */
export class Confetti {
  constructor(scene) {
    this.count = 420;
    const geometry = new THREE.BufferGeometry();
    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    this.sizes = new Float32Array(this.count);
    this.parts = new Array(this.count);
    const palette = [0xffd479, 0x6ff2ff, 0xff8a7a, 0x9ef0a0, 0xffffff, 0xc9a7ff];
    for (let i = 0; i < this.count; i += 1) {
      const color = new THREE.Color(palette[i % palette.length]);
      this.parts[i] = { x: 0, y: -9999, z: 0, vx: 0, vy: 0, vz: 0, spin: Math.random() * 6, life: 0 };
      this.positions[i * 3 + 1] = -9999;
      this.colors[i * 3] = color.r;
      this.colors[i * 3 + 1] = color.g;
      this.colors[i * 3 + 2] = color.b;
      this.sizes[i] = 0.09 + Math.random() * 0.09;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));
    this.material = new THREE.PointsMaterial({
      size: 0.24,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
      map: null,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.geometry = geometry;
    scene.add(this.points);
  }

  /** Rain confetti in a box around a point in the world. */
  celebrate(cx, cy, cz, spread = 14) {
    for (let i = 0; i < this.count; i += 1) {
      const part = this.parts[i];
      part.x = cx + (Math.random() - 0.5) * spread;
      part.y = cy + Math.random() * spread * 0.7;
      part.z = cz + (Math.random() - 0.5) * spread;
      part.vx = (Math.random() - 0.5) * 1.4;
      part.vy = -0.6 - Math.random() * 1.6;
      part.vz = (Math.random() - 0.5) * 1.4;
      part.life = 8 + Math.random() * 8;
      this.positions[i * 3] = part.x;
      this.positions[i * 3 + 1] = part.y;
      this.positions[i * 3 + 2] = part.z;
    }
    this.geometry.attributes.position.needsUpdate = true;
  }

  update(dt, time) {
    for (let i = 0; i < this.count; i += 1) {
      const part = this.parts[i];
      if (part.life <= 0) continue;
      part.life -= dt;
      part.vy -= 2.4 * dt;
      part.vy = Math.max(-5, part.vy);
      const sway = Math.sin(time * 2 + part.spin) * 0.55;
      part.x += (part.vx + sway) * dt;
      part.y += part.vy * dt;
      part.z += (part.vz + Math.cos(time * 1.7 + part.spin) * 0.4) * dt;
      this.positions[i * 3] = part.x;
      this.positions[i * 3 + 1] = part.y;
      this.positions[i * 3 + 2] = part.z;
      if (part.y < -20) part.life = 0;
    }
    this.geometry.attributes.position.needsUpdate = true;
  }
}

// Authored in this session.
