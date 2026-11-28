// The stage around the isles: a bright painted sky dome with a warm sun, drifting clouds, a far cloud
// sea below the islands, fog into the blue distance and the meadow's little lake. It also owns the
// lighting: one warm shadow-casting sun, a cool sky fill, and a cool bounce from below so the sky
// island's ceiling — the floor after a flip — never reads as a black slab.
import * as THREE from 'three';
import { WORLD } from './config.js';

export const SUN_DIRECTION = new THREE.Vector3(0.46, 0.63, 0.62).normalize();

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
    vec3 sky = mix(horizonColor, midColor, smoothstep(-0.02, 0.30, h));
    sky = mix(sky, topColor, smoothstep(0.26, 0.92, h));
    vec3 below = mix(lowColor, abyssColor, smoothstep(0.0, -0.5, h));
    vec3 color = mix(below, sky, smoothstep(-0.055, 0.045, h));

    float sun = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
    color += sunColor * pow(sun, 1400.0) * 2.2;
    color += sunColor * pow(sun, 26.0) * 0.34;
    color += sunColor * pow(sun, 5.0) * 0.10;
    // A bright haze band right at the horizon, where the two islands meet the sky.
    color += vec3(0.14, 0.12, 0.06) * pow(1.0 - abs(h), 12.0);
    // A faint cool lift far below, so the cloud sea has something to sit in.
    color += vec3(0.05, 0.10, 0.16) * smoothstep(0.02, -0.45, h);

    gl_FragColor = vec4(color, 1.0);
  }
`;

export class Environment {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.time = 0;

    scene.fog = new THREE.Fog(0xcfe6f7, 126, 340);

    // ---- sky dome
    this.domeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color('#3f8ede') },
        midColor: { value: new THREE.Color('#a8d8f6') },
        horizonColor: { value: new THREE.Color('#ffeacd') },
        lowColor: { value: new THREE.Color('#dcefff') },
        abyssColor: { value: new THREE.Color('#7ea8d8') },
        sunColor: { value: new THREE.Color('#fff6d6') },
        sunDir: { value: SUN_DIRECTION.clone() },
      },
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(480, 48, 32), this.domeMaterial);
    dome.frustumCulled = false;
    scene.add(dome);

    // ---- the sun itself: a soft disc far along the light direction
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({
      map: textures.sun,
      color: '#fff8dc',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    sun.position.copy(SUN_DIRECTION).multiplyScalar(430);
    sun.scale.setScalar(168);
    scene.add(sun);

    // ---- lights: a bright sky fill, one warm key with shadows, a cool rim and a bounce from below
    this.hemisphere = new THREE.HemisphereLight('#d8ecff', '#8f9a6a', 1.62);
    scene.add(this.hemisphere);

    this.sunLight = new THREE.DirectionalLight('#fff0ce', 2.55);
    this.sunLight.position.copy(SUN_DIRECTION).multiplyScalar(150);
    this.sunLight.target.position.set(WORLD.CX, 36, WORLD.CZ);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const shadow = this.sunLight.shadow.camera;
    shadow.left = -84;
    shadow.right = 84;
    shadow.top = 92;
    shadow.bottom = -92;
    shadow.near = 10;
    shadow.far = 320;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.05;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight('#a6d2ff', 0.5);
    rim.position.set(-70, 34, -84);
    scene.add(rim);

    // Upward light: fills the underside of the sky island and the belly of the meadow.
    const bounce = new THREE.DirectionalLight('#bfe4ff', 0.72);
    bounce.position.set(WORLD.CX + 26, 14, WORLD.CZ + 18);
    bounce.target.position.set(WORLD.CX + 7, WORLD.SKY_BOTTOM, WORLD.CZ - 5);
    scene.add(bounce);
    scene.add(bounce.target);

    const emberGlow = new THREE.PointLight('#ffb066', 42, 46, 2);
    emberGlow.position.set(WORLD.CX - 8, WORLD.GROUND_TOP + 6, WORLD.CZ + 14);
    scene.add(emberGlow);

    // ---- clouds: soft sheets high above the isles, drifting east
    this.clouds = new THREE.Group();
    this.clouds.name = 'clouds';
    scene.add(this.clouds);
    this.cloudSprites = [];
    let state = 1234567;
    const rand = () => {
      state = (Math.imul(state ^ (state >>> 11), 2654435761) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < 26; i += 1) {
      const high = i % 3 === 0;
      const material = new THREE.MeshBasicMaterial({
        map: textures.cloud,
        transparent: true,
        depthWrite: false,
        opacity: high ? 0.42 : 0.58,
        color: high ? '#fffaf0' : '#ffffff',
        fog: true,
      });
      const size = (high ? 104 : 58) + rand() * (high ? 96 : 66);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.62), material);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(
        WORLD.CX + (rand() - 0.5) * 260,
        (high ? 112 : 84) + rand() * 18,
        WORLD.CZ + (rand() - 0.5) * 260,
      );
      this.clouds.add(plane);
      this.cloudSprites.push({ plane, speed: 0.5 + rand() * 0.9 });
    }

    // ---- the cloud sea far below: the isles float over a bright floor of cloud, not over nothing
    this.cloudSea = new THREE.Group();
    this.cloudSea.name = 'cloud-sea';
    scene.add(this.cloudSea);
    this.cloudSeaSprites = [];
    for (let i = 0; i < 16; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        map: textures.cloud,
        transparent: true,
        depthWrite: false,
        opacity: 0.5 + rand() * 0.28,
        color: '#f2f9ff',
        fog: true,
      });
      const size = 120 + rand() * 110;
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
      new THREE.CircleGeometry(WORLD.LAKE.radius + 1.6, 48),
      new THREE.MeshPhongMaterial({
        map: textures.water,
        color: '#b6f2f4',
        transparent: true,
        opacity: 0.8,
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
    for (const { plane, speed } of this.cloudSprites) {
      plane.position.x += speed * dt;
      if (plane.position.x > WORLD.CX + 180) plane.position.x = WORLD.CX - 180;
    }
    for (const { plane, speed } of this.cloudSeaSprites) {
      plane.position.x += speed * dt * 0.7;
      if (plane.position.x > WORLD.CX + 210) plane.position.x = WORLD.CX - 210;
    }
    this.sunLight.intensity = 2.55 + Math.sin(time * 0.6) * 0.06;
  }
}

// Authored in this session.
