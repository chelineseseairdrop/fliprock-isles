// The stage around the isles: a painted sky dome with a warm sun and its bloom, three layers of cloud
// (high sheets, a horizon band, and the cloud sea far below), fog into the blue distance and the
// meadow's little lake. It also owns the lighting: one warm shadow-casting sun, a cool sky fill, a rim
// light, and a cool bounce from below so the sky island's ceiling — the floor after a flip — never
// reads as a black slab.
import * as THREE from 'three';
import { WORLD } from './config.js';

export const SUN_DIRECTION = new THREE.Vector3(0.44, 0.66, 0.6).normalize();

const DOME_VERTEX = `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DOME_FRAGMENT = `
  uniform vec3 topColor;
  uniform vec3 midColor;
  uniform vec3 horizonColor;
  uniform vec3 lowColor;
  uniform vec3 abyssColor;
  uniform vec3 sunColor;
  uniform vec3 sunDir;
  varying vec3 vDir;

  void main() {
    float h = vDir.y;
    vec3 sky = mix(horizonColor, midColor, smoothstep(-0.03, 0.34, h));
    sky = mix(sky, topColor, smoothstep(0.30, 0.95, h));
    vec3 below = mix(lowColor, abyssColor, smoothstep(0.0, -0.55, h));
    vec3 color = mix(below, sky, smoothstep(-0.06, 0.05, h));

    // The sun: a small core, a wide bloom and a soft sky-wide scatter.
    float sun = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
    color += sunColor * pow(sun, 2200.0) * 2.4;
    color += sunColor * pow(sun, 40.0) * 0.30;
    color += sunColor * pow(sun, 6.0) * 0.07;
    // A thin pale haze right at the horizon, where the isles meet the sky.
    color += vec3(0.10, 0.10, 0.08) * pow(1.0 - abs(h), 16.0);
    // A cool lift far below, so the cloud sea has something to sit in.
    color += vec3(0.04, 0.09, 0.15) * smoothstep(0.04, -0.5, h);

    gl_FragColor = vec4(color, 1.0);
  }
`;

/** A small deterministic generator for the cloud layout, independent of the terrain's seed. */
function cloudRand(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state ^ (state >>> 11), 2654435761) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export class Environment {
  constructor(scene, textures) {
    this.scene = scene;
    this.time = 0;

    scene.fog = new THREE.Fog(0xd6ecfb, 155, 405);

    // ---- the sky dome: one back-faced sphere, shaded entirely in its fragment shader
    this.domeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color('#2f7fd2') },
        midColor: { value: new THREE.Color('#8fd1f6') },
        horizonColor: { value: new THREE.Color('#f8f2e2') },
        lowColor: { value: new THREE.Color('#e6f4ff') },
        abyssColor: { value: new THREE.Color('#86abd6') },
        sunColor: { value: new THREE.Color('#fff6d8') },
        sunDir: { value: SUN_DIRECTION.clone() },
      },
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(460, 40, 26), this.domeMaterial);
    dome.frustumCulled = false;
    scene.add(dome);

    // ---- the sun: a soft core, its wide bloom, and a warm sheet of air under both
    this.sunGroup = new THREE.Group();
    this.sunGroup.name = 'sun';
    scene.add(this.sunGroup);
    const sunCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: textures.sun,
      color: '#fff8dc',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      opacity: 0.82,
    }));
    sunCore.scale.setScalar(128);
    this.sunGroup.add(sunCore);
    const sunBloom = new THREE.Sprite(new THREE.SpriteMaterial({
      map: textures.glow,
      color: '#ffdca8',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      opacity: 0.16,
    }));
    sunBloom.scale.setScalar(360);
    this.sunGroup.add(sunBloom);
    this.sunGroup.position.copy(SUN_DIRECTION).multiplyScalar(420);

    // ---- lights: a bright sky fill, one warm key with shadows, a cool rim and a bounce from below
    this.hemisphere = new THREE.HemisphereLight('#dcefff', '#93a06d', 1.4);
    scene.add(this.hemisphere);

    this.sunLight = new THREE.DirectionalLight('#fff1d2', 2.1);
    this.sunLight.position.copy(SUN_DIRECTION).multiplyScalar(150);
    this.sunLight.target.position.set(WORLD.CX, 36, WORLD.CZ);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1536, 1536);
    const shadow = this.sunLight.shadow.camera;
    shadow.left = -80;
    shadow.right = 80;
    shadow.top = 88;
    shadow.bottom = -88;
    shadow.near = 10;
    shadow.far = 320;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.06;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // A cool rim from behind the isles, to peel their silhouettes off the sky.
    const rim = new THREE.DirectionalLight('#a8d4ff', 0.52);
    rim.position.set(-70, 34, -84);
    scene.add(rim);

    // Upward light: fills the underside of the sky island and the belly of the meadow.
    const bounce = new THREE.DirectionalLight('#c4e8ff', 0.8);
    bounce.position.set(WORLD.CX + 26, 14, WORLD.CZ + 18);
    bounce.target.position.set(WORLD.CX + 7, WORLD.SKY_BOTTOM, WORLD.CZ - 5);
    scene.add(bounce);
    scene.add(bounce.target);

    // Two warm lamps under the meadow's ember pads, so the grass near spawn glows at its rim.
    this.emberLights = [];
    for (const [x, y, z, strength] of [
      [WORLD.CX - 8, WORLD.GROUND_TOP + 5, WORLD.CZ + 14, 38],
      [WORLD.CX + 12, WORLD.GROUND_TOP + 4, WORLD.CZ - 6, 22],
    ]) {
      const ember = new THREE.PointLight('#ffb066', strength, 40, 2);
      ember.position.set(x, y, z);
      scene.add(ember);
      this.emberLights.push(ember);
    }

    const rand = cloudRand(1234567);

    // ---- clouds: soft sheets high above the isles, drifting east
    this.clouds = new THREE.Group();
    this.clouds.name = 'clouds';
    scene.add(this.clouds);
    this.cloudSprites = [];
    for (let i = 0; i < 18; i += 1) {
      const high = i % 3 === 0;
      const material = new THREE.MeshBasicMaterial({
        map: textures.cloud,
        transparent: true,
        depthWrite: false,
        opacity: high ? 0.4 : 0.56,
        color: high ? '#fffaf0' : '#ffffff',
        fog: true,
      });
      const size = (high ? 104 : 58) + rand() * (high ? 92 : 64);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.62), material);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(
        WORLD.CX + (rand() - 0.5) * 250,
        (high ? 110 : 84) + rand() * 18,
        WORLD.CZ + (rand() - 0.5) * 250,
      );
      this.clouds.add(plane);
      this.cloudSprites.push({ plane, speed: 0.5 + rand() * 0.9 });
    }

    // ---- a far ring of upright cloud banks at the horizon: depth behind the two isles
    this.horizon = new THREE.Group();
    this.horizon.name = 'horizon-clouds';
    scene.add(this.horizon);
    this.horizonBanks = [];
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * Math.PI * 2 + rand() * 0.2;
      const distance = 250 + rand() * 70;
      const material = new THREE.MeshBasicMaterial({
        map: textures.cloud,
        transparent: true,
        depthWrite: false,
        opacity: 0.28 + rand() * 0.16,
        color: '#ffffff',
        fog: false,
      });
      const width = 110 + rand() * 110;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 0.34), material);
      plane.position.set(
        WORLD.CX + Math.cos(angle) * distance,
        -4 + rand() * 40,
        WORLD.CZ + Math.sin(angle) * distance,
      );
      plane.lookAt(WORLD.CX, plane.position.y, WORLD.CZ);
      this.horizon.add(plane);
      this.horizonBanks.push({ plane, speed: 0.08 + rand() * 0.12, phase: rand() * 6.28 });
    }

    // ---- the cloud sea far below: the isles float over a bright floor of cloud, not over nothing
    this.cloudSea = new THREE.Group();
    this.cloudSea.name = 'cloud-sea';
    scene.add(this.cloudSea);
    this.cloudSeaSprites = [];
    for (let i = 0; i < 11; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        map: textures.cloud,
        transparent: true,
        depthWrite: false,
        opacity: 0.5 + rand() * 0.26,
        color: '#f2f9ff',
        fog: true,
      });
      const size = 130 + rand() * 110;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.8), material);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(
        WORLD.CX + (rand() - 0.5) * 300,
        -34 - rand() * 26,
        WORLD.CZ + (rand() - 0.5) * 300,
      );
      this.cloudSea.add(plane);
      this.cloudSeaSprites.push({ plane, speed: 0.35 + rand() * 0.5 });
    }

    // ---- the lake: a gently moving sheet of water in the meadow's basin
    this.waterTexture = textures.water;
    this.water = new THREE.Mesh(
      new THREE.CircleGeometry(WORLD.LAKE.radius + 1.8, 40),
      new THREE.MeshPhongMaterial({
        map: textures.water,
        color: '#bff6f6',
        transparent: true,
        opacity: 0.82,
        shininess: 110,
        specular: '#ffffff',
        depthWrite: false,
      }),
    );
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(WORLD.LAKE.x, WORLD.WATER_Y, WORLD.LAKE.z);
    this.water.receiveShadow = true;
    scene.add(this.water);
  }

  /** Drift the clouds, ripple the lake and let the sun's glow breathe. */
  update(dt, time) {
    this.time = time;
    this.waterTexture.offset.x = (time * 0.012) % 1;
    this.waterTexture.offset.y = (time * 0.007) % 1;
    this.water.position.y = WORLD.WATER_Y + Math.sin(time * 0.8) * 0.04;

    // Clouds wrap a long way out, so the sky never shows a seam where one turns around.
    for (const { plane, speed } of this.cloudSprites) {
      plane.position.x += speed * dt;
      if (plane.position.x > WORLD.CX + 175) plane.position.x = WORLD.CX - 175;
    }
    for (const { plane, speed } of this.cloudSeaSprites) {
      plane.position.x += speed * dt * 0.7;
      if (plane.position.x > WORLD.CX + 205) plane.position.x = WORLD.CX - 205;
    }
    for (const { plane, speed, phase } of this.horizonBanks) {
      plane.position.y += Math.sin(time * speed + phase) * dt * 0.6;
      plane.material.opacity = 0.22 + 0.1 * Math.sin(time * 0.2 + phase);
    }

    this.sunLight.intensity = 2.5 + Math.sin(time * 0.6) * 0.05;
    this.sunGroup.children[1].material.opacity = 0.12 + Math.sin(time * 0.35) * 0.02;
    for (let i = 0; i < this.emberLights.length; i += 1) {
      const light = this.emberLights[i];
      light.intensity = (i === 0 ? 38 : 22) * (0.92 + 0.08 * Math.sin(time * 2.3 + i * 2));
    }
  }
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
