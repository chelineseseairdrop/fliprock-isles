// The stage around the isles: a painted sunrise gradient dome, a low warm sun, soft drifting clouds, fog
// into the blue distance and the little lake's water. Also the one shadow-casting light, aimed so the
// meadow and the underside of the sky isle both read.
import * as THREE from 'three';
import { WORLD } from './config.js';

export const SUN_DIRECTION = new THREE.Vector3(0.58, 0.66, 0.46).normalize();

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
    vec3 sky = mix(horizonColor, midColor, smoothstep(-0.02, 0.34, h));
    sky = mix(sky, topColor, smoothstep(0.28, 0.95, h));
    vec3 below = mix(lowColor, abyssColor, smoothstep(0.0, -0.55, h));
    vec3 color = mix(below, sky, smoothstep(-0.05, 0.05, h));

    float sun = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
    color += sunColor * pow(sun, 900.0) * 1.6;
    color += sunColor * pow(sun, 24.0) * 0.30;
    color += sunColor * pow(sun, 5.0) * 0.07;
    color += vec3(0.10, 0.16, 0.22) * smoothstep(0.02, -0.34, h);

    gl_FragColor = vec4(color, 1.0);
  }
`;

export class Environment {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.time = 0;

    scene.fog = new THREE.Fog(0xb7ccdb, 95, 300);

    // ---- sky dome
    this.domeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color('#3d7fc4') },
        midColor: { value: new THREE.Color('#9fc6e4') },
        horizonColor: { value: new THREE.Color('#ffd7a8') },
        lowColor: { value: new THREE.Color('#f4b487') },
        abyssColor: { value: new THREE.Color('#1a2440') },
        sunColor: { value: new THREE.Color('#fff0c4') },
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
      color: '#fff4d0',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    sun.position.copy(SUN_DIRECTION).multiplyScalar(420);
    sun.scale.setScalar(150);
    scene.add(sun);

    // ---- lights: a warm key with shadows, a cool sky fill, a little warm bounce from the meadow
    this.hemisphere = new THREE.HemisphereLight('#bfe2ff', '#7d5334', 1.45);
    scene.add(this.hemisphere);

    this.sunLight = new THREE.DirectionalLight('#ffddb0', 2.35);
    this.sunLight.position.copy(SUN_DIRECTION).multiplyScalar(140);
    this.sunLight.target.position.set(WORLD.CX, 36, WORLD.CZ);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const shadow = this.sunLight.shadow.camera;
    shadow.left = -76;
    shadow.right = 76;
    shadow.top = 82;
    shadow.bottom = -82;
    shadow.near = 10;
    shadow.far = 300;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.045;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    const fill = new THREE.DirectionalLight('#8fc4ef', 0.42);
    fill.position.set(-60, 30, -80);
    scene.add(fill);

    // ---- clouds: two layers of soft sheets, high above the isles and drifting east
    this.clouds = new THREE.Group();
    this.clouds.name = 'clouds';
    scene.add(this.clouds);
    this.cloudSprites = [];
    let state = 1234567;
    const rand = () => {
      state = (Math.imul(state ^ (state >>> 11), 2654435761) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < 22; i += 1) {
      const high = i % 3 === 0;
      const material = new THREE.MeshBasicMaterial({
        map: textures.cloud,
        transparent: true,
        depthWrite: false,
        opacity: high ? 0.34 : 0.5,
        color: high ? '#fff3e2' : '#ffffff',
        fog: true,
      });
      const size = (high ? 90 : 52) + rand() * (high ? 90 : 60);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.62), material);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(
        WORLD.CX + (rand() - 0.5) * 240,
        (high ? 106 : 78) + rand() * 16,
        WORLD.CZ + (rand() - 0.5) * 240,
      );
      this.clouds.add(plane);
      this.cloudSprites.push({ plane, speed: 0.5 + rand() * 0.9 });
    }

    // ---- the lake: a gently moving sheet of water in the meadow's basin
    this.waterTexture = textures.water;
    this.water = new THREE.Mesh(
      new THREE.CircleGeometry(WORLD.LAKE.radius + 0.9, 48),
      new THREE.MeshPhongMaterial({
        map: textures.water,
        color: '#a9eef2',
        transparent: true,
        opacity: 0.82,
        shininess: 90,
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
    this.water.position.y = WORLD.WATER_Y + Math.sin(time * 0.8) * 0.035;
    for (const { plane, speed } of this.cloudSprites) {
      plane.position.x += speed * dt;
      if (plane.position.x > WORLD.CX + 170) plane.position.x = WORLD.CX - 170;
    }
  }
}

// Authored in this session.
