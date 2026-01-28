
// FIX: Correctly import React hooks. The original import statement was malformed.
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GameState, Interactable } from './types';
import { CONFIG, MATERIAL_PALETTES } from './constants';
import { DotFieldMaterial } from './engine/DotFieldMaterial';
import { InteractionSystem } from './engine/InteractionSystem';
import { TransitionController } from './engine/TransitionController';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';


// --- Movement Schema Constants ---
const WALK_SPEED = 21.6; // Reduced by another 25% from 28.8
const TURN_SPEED = 1.8; // Radians per second for A/D turning
const HEAD_BOB_FREQUENCY = 12.0;
const HEAD_BOB_AMPLITUDE = 0.04;
const BASE_CAMERA_HEIGHT = 1.7;

const App: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gameState, setGameState] = useState<GameState>(GameState.TITLE_DOOR);
  const [isHovering, setIsHovering] = useState(false);
  const [roomIndex, setRoomIndex] = useState(0);
  const [isControlsVisible, setIsControlsVisible] = useState(false);
  const [gameStarted, setGameStarted] = useState(false);
  const [examineTooltip, setExamineTooltip] = useState<string | null>(null);
  const [showEnding, setShowEnding] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);

  // Engine Refs
  const sceneRef = useRef(new THREE.Scene());
  const cameraRef = useRef(new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1000));
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const interactionSystemRef = useRef(new InteractionSystem());
  const transitionControllerRef = useRef(new TransitionController());
  const sceneGroupRef = useRef(new THREE.Group());
  const clockRef = useRef(new THREE.Clock());
  // FIX: useRef<number>() requires an initial value. Initialize with 0.
  const animationFrameId = useRef<number>(0);

  // Input & Movement State
  const keysRef = useRef<Record<string, boolean>>({});
  const headBobTimeRef = useRef(0);

  useEffect(() => {
    if (!canvasRef.current) return;

    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      antialias: true,
      alpha: true,
    });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 1);
    rendererRef.current = renderer;

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(sceneRef.current, cameraRef.current));
    // Tuned bloom pass: lower strength, smaller radius, higher threshold for a more subtle, focused glow
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.4, 0.85);
    composer.addPass(bloomPass);
    composerRef.current = composer;

    sceneRef.current.add(sceneGroupRef.current);
    transitionControllerRef.current.setSceneRoot(sceneGroupRef.current);

    cameraRef.current.position.set(0, BASE_CAMERA_HEIGHT, 10);
    cameraRef.current.rotation.order = 'YXZ';

    const onKeyDown = (e: KeyboardEvent) => {
        if (e.code === 'KeyE' && !e.repeat) {
            if (showTutorial) {
                setShowTutorial(false);
            } else if (gameStarted && !showEnding) {
                setIsControlsVisible(prev => !prev);
            }
        }
        keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => (keysRef.current[e.code] = false);
    
    const onMouseDown = (e: MouseEvent) => {
        if (!gameStarted) return;
        if (document.pointerLockElement !== canvasRef.current) {
            canvasRef.current?.requestPointerLock();
            return;
        }

        if (e.button === 0) {
            interactionSystemRef.current.click();
        } else if (e.button === 2) {
            const hover = interactionSystemRef.current.getCurrentHover();
            if (hover?.examineText) {
                setExamineTooltip(hover.examineText);
                setTimeout(() => setExamineTooltip(null), 3000);
            }
        }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onMouseMove = (e: MouseEvent) => {
        if (document.pointerLockElement === canvasRef.current && gameStarted) {
            const sensitivity = 0.002;
            cameraRef.current.rotation.y -= e.movementX * sensitivity;
            cameraRef.current.rotation.x -= e.movementY * sensitivity;
            cameraRef.current.rotation.x = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, cameraRef.current.rotation.x));
        }
    };
    
    const handleResize = () => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        cameraRef.current.aspect = width / height;
        cameraRef.current.updateProjectionMatrix();
        renderer.setSize(width, height);
        composer.setSize(width, height);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', handleResize);

    const animate = () => {
      const delta = clockRef.current.getDelta();
      const time = clockRef.current.getElapsedTime();

      // --- Movement Logic ---
      if (document.pointerLockElement === canvasRef.current && gameStarted) {
          // --- Turning with A/D ---
          if (keysRef.current['KeyA']) {
              cameraRef.current.rotation.y += TURN_SPEED * delta;
          }
          if (keysRef.current['KeyD']) {
              cameraRef.current.rotation.y -= TURN_SPEED * delta;
          }

          const forward = new THREE.Vector3();
          cameraRef.current.getWorldDirection(forward);
          
          const moveDirection = new THREE.Vector3();
          if (keysRef.current['KeyW']) moveDirection.add(forward);
          if (keysRef.current['KeyS']) moveDirection.sub(forward);
          
          const isMoving = moveDirection.lengthSq() > 0;

          if (isMoving) {
              moveDirection.normalize().multiplyScalar(WALK_SPEED * delta);
              cameraRef.current.position.add(moveDirection);

              headBobTimeRef.current += delta;
              const bobOffset = Math.sin(headBobTimeRef.current * HEAD_BOB_FREQUENCY) * HEAD_BOB_AMPLITUDE;
              cameraRef.current.position.y = BASE_CAMERA_HEIGHT + bobOffset;
          } else {
              headBobTimeRef.current = 0;
              cameraRef.current.position.y += (BASE_CAMERA_HEIGHT - cameraRef.current.position.y) * 0.1;
          }
      }
      // --- End Movement Logic ---
      
      // --- Custom Animations ---
      const dogTail = sceneGroupRef.current.getObjectByName('dogTail');
      if (dogTail) {
          dogTail.rotation.z = Math.sin(time * 8.0) * 0.6; // Wagging animation
      }

      interactionSystemRef.current.update(cameraRef.current);
      setIsHovering(interactionSystemRef.current.isHovering());

      sceneGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms?.uTime) obj.material.uniforms.uTime.value = time;
          if (obj.material.uniforms?.uCameraPosition) obj.material.uniforms.uCameraPosition.value.copy(cameraRef.current.position);
        }
      });

      if (composerRef.current) {
        composerRef.current.render();
      }
      animationFrameId.current = requestAnimationFrame(animate);
    };

    animate();
    loadScene(GameState.TITLE_DOOR);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', handleResize);
      if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
      if (rendererRef.current) rendererRef.current.dispose();
      // FIX: EffectComposer does not have a `dispose` method. Removing this call fixes the error.
    };
  }, [gameStarted, showTutorial]); // Added showTutorial to dependency array

  const loadScene = async (state: GameState, nextRoomIndex?: number) => {
    const isFirstLoad = gameState === GameState.TITLE_DOOR && state === GameState.TITLE_DOOR;
    const isResettingFromEnd = gameState === GameState.ENDING && state === GameState.TITLE_DOOR;

    if (!isFirstLoad && !isResettingFromEnd) {
        await transitionControllerRef.current.startCollapse();
        await new Promise(r => setTimeout(r, 1000));
    }

    while(sceneGroupRef.current.children.length > 0){ 
        const child = sceneGroupRef.current.children[0];
        sceneGroupRef.current.remove(child); 
        if (child instanceof THREE.Mesh || child instanceof THREE.Points) {
            child.geometry.dispose();
            if(Array.isArray(child.material)) child.material.forEach(m => m.dispose());
            else if(child.material instanceof THREE.Material) child.material.dispose();
        }
    }
    interactionSystemRef.current.clear();
    transitionControllerRef.current.reset();
    cameraRef.current.fov = (state === GameState.TITLE_DOOR || state === GameState.CORRIDOR) ? 50 : 75;
    cameraRef.current.updateProjectionMatrix();
    headBobTimeRef.current = 0;

    switch (state) {
      case GameState.TITLE_DOOR: setupTitleDoor(); break;
      case GameState.CORRIDOR: setupCorridor(nextRoomIndex ?? roomIndex); break;
      case GameState.ROOM1: setupRoom1(); break;
      case GameState.ROOM2: setupRoom2(); break;
      case GameState.ROOM3: setupRoom3(); break;
      case GameState.CITY_VIEW: setupCityView(); break;
      case GameState.ROOM4: setupRoom4(); break;
      case GameState.ROOM5: setupRoom5(); break;
      case GameState.ENDING: setupEnding(); break;
    }
    setGameState(state);
    if (!isFirstLoad && !isResettingFromEnd) await transitionControllerRef.current.startReform();
  };
  
  const createDotMesh = (
    geom: THREE.BufferGeometry, 
    palette: {base: string, accent: string}, 
    isInteractive = false, 
    density = 0.8,
    pointLight: { pos: THREE.Vector3, color: THREE.Color, intensity: number, radius: number } | null = null
  ) => {
    const base = palette.base;
    const accent = palette.accent;

    const mat = new DotFieldMaterial({
      uniforms: {
        uBaseColor: { value: new THREE.Color(base) },
        uAccentColor: { value: new THREE.Color(accent) },
        uFlickerEnabled: { value: isInteractive ? 1.0 : 0.0 },
        uFlickerStrength: { value: isInteractive ? 0.3 : 0.0 },
        uFlickerSpeed: { value: 0.2 },
        uBrightness: { value: isInteractive ? 4.0 : 1.0 },
        uDensity: { value: density },
        uShimmerAmount: { value: isInteractive ? 0.8 : 0.2 },
        uHasPointLight: { value: pointLight ? 1.0 : 0.0 },
        uPointLightPos: { value: pointLight?.pos || new THREE.Vector3() },
        uPointLightColor: { value: pointLight?.color || new THREE.Color() },
        uPointLightIntensity: { value: pointLight?.intensity || 0.0 },
        uPointLightRadius: { value: pointLight?.radius || 0.0 },
      }
    });
    const mesh = new THREE.Mesh(geom, mat);
    transitionControllerRef.current.registerMaterial(mat);
    return mesh;
  };

  const setupTitleDoor = () => {
    cameraRef.current.position.set(0, BASE_CAMERA_HEIGHT, 9);
    cameraRef.current.lookAt(0, 1.5, 0);

    const DENSE = 0.9;
    const SPARSE = 0.85;
    
    // --- Moon ---
    const moonPalette = { base: '#ffffff', accent: '#f0f0f0' };
    const moon = createDotMesh(new THREE.SphereGeometry(2.5, 32, 32), moonPalette, true, 1.0);
    moon.position.set(10, 12, -25);
    sceneGroupRef.current.add(moon);

    const moonInteractionMesh = new THREE.Mesh(new THREE.SphereGeometry(4, 32, 32), new THREE.MeshBasicMaterial({ visible: false }));
    moonInteractionMesh.position.copy(moon.position);
    sceneGroupRef.current.add(moonInteractionMesh);
    interactionSystemRef.current.register({
        id: 'moon', mesh: moonInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
        examineText: "Luna, Tick.",
        onClick: () => {},
        setFlickerEnabled: () => {}
    });

    const house = createDotMesh(new THREE.BoxGeometry(10, 4.5, 0.5), MATERIAL_PALETTES.STRUCTURE, false, DENSE);
    house.position.set(0, 2.25, 0);
    sceneGroupRef.current.add(house);
    
    const doorSlab = createDotMesh(new THREE.BoxGeometry(1.6, 3.0, 0.05), MATERIAL_PALETTES.DOOR, false, DENSE);
    doorSlab.position.set(0, 1.5, 0.28);
    sceneGroupRef.current.add(doorSlab);
    
    const winL = createDotMesh(new THREE.PlaneGeometry(1.5, 1.5), MATERIAL_PALETTES.LIGHT_SOURCE, true, DENSE);
    winL.position.set(-3, 2.2, 0.28);
    const winR = createDotMesh(new THREE.PlaneGeometry(1.5, 1.5), MATERIAL_PALETTES.LIGHT_SOURCE, true, DENSE);
    winR.position.set(3, 2.2, 0.28);
    sceneGroupRef.current.add(winL, winR);
    
    const doorbell = createDotMesh(new THREE.SphereGeometry(0.12, 16, 16), MATERIAL_PALETTES.LIGHT_SOURCE, true, DENSE);
    doorbell.position.set(1.1, 1.8, 0.28);
    sceneGroupRef.current.add(doorbell);

    const doorbellInteractionMesh = new THREE.Mesh(new THREE.SphereGeometry(0.25), new THREE.MeshBasicMaterial({ visible: false }));
    doorbellInteractionMesh.position.copy(doorbell.position);
    sceneGroupRef.current.add(doorbellInteractionMesh);
    
    const addressGroup = new THREE.Group();
    const segThickness = 0.08;
    const digitWidth = 0.3;
    const digitHeight = 0.5;
    const palette = MATERIAL_PALETTES.INTERACTIVE;

    const num6Group = new THREE.Group();
    const n6_vLeft = createDotMesh(new THREE.BoxGeometry(segThickness, digitHeight, segThickness), palette, true, DENSE);
    n6_vLeft.position.x = -digitWidth / 2 + segThickness / 2;
    const n6_vRightBottom = createDotMesh(new THREE.BoxGeometry(segThickness, digitHeight / 2 + segThickness, segThickness), palette, true, DENSE);
    n6_vRightBottom.position.set(digitWidth / 2 - segThickness / 2, -digitHeight / 4, 0);
    const n6_hTop = createDotMesh(new THREE.BoxGeometry(digitWidth, segThickness, segThickness), palette, true, DENSE);
    n6_hTop.position.y = digitHeight / 2 - segThickness / 2;
    const n6_hMid = createDotMesh(new THREE.BoxGeometry(digitWidth, segThickness, segThickness), palette, true, DENSE);
    const n6_hBottom = createDotMesh(new THREE.BoxGeometry(digitWidth, segThickness, segThickness), palette, true, DENSE);
    n6_hBottom.position.y = -digitHeight / 2 + segThickness / 2;
    num6Group.add(n6_vLeft, n6_vRightBottom, n6_hTop, n6_hMid, n6_hBottom);
    num6Group.position.set(-1.1, 2.1, 0.28);

    const num7Group = new THREE.Group();
    const n7_hTop = createDotMesh(new THREE.BoxGeometry(digitWidth, segThickness, segThickness), palette, true, DENSE);
    n7_hTop.position.y = digitHeight / 2 - segThickness / 2;
    const n7_vRight = createDotMesh(new THREE.BoxGeometry(segThickness, digitHeight, segThickness), palette, true, DENSE);
    n7_vRight.position.x = digitWidth / 2 - segThickness / 2;
    num7Group.add(n7_hTop, n7_vRight);
    num7Group.position.set(-1.1, 1.5, 0.28);
    
    addressGroup.add(num6Group, num7Group);
    sceneGroupRef.current.add(addressGroup);
    
    const addressInteractionMesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
    addressInteractionMesh.position.set(-1.1, 1.8, 0.28);
    sceneGroupRef.current.add(addressInteractionMesh);

    const createBush = (pos: THREE.Vector3, baseRadius: number) => {
      const group = new THREE.Group();
      for(let i=0; i<8; i++) {
          const clumpRadius = baseRadius * THREE.MathUtils.randFloat(0.4, 0.8);
          const clumpPos = new THREE.Vector3((Math.random() - 0.5) * baseRadius, (Math.random() - 0.8) * baseRadius * 0.5, (Math.random() - 0.5) * baseRadius * 0.5);
          const clump = createDotMesh(new THREE.SphereGeometry(clumpRadius, 8, 8), MATERIAL_PALETTES.VEGETATION, false, DENSE);
          clump.position.copy(clumpPos);
          group.add(clump);
      }
      group.position.copy(pos);
      return group;
    }
    
    sceneGroupRef.current.add(createBush(new THREE.Vector3(-2.2, 0, 0.8), 1.2));
    sceneGroupRef.current.add(createBush(new THREE.Vector3(-3.5, 0, 0.8), 1.2));
    sceneGroupRef.current.add(createBush(new THREE.Vector3(2.2, 0, 0.8), 1.2));
    sceneGroupRef.current.add(createBush(new THREE.Vector3(3.5, 0, 0.8), 1.2));
    
    const step = createDotMesh(new THREE.BoxGeometry(2.5, 0.15, 1), MATERIAL_PALETTES.STRUCTURE, false, DENSE);
    step.position.set(0, 0.075, 0.7);
    sceneGroupRef.current.add(step);

    const ground = createDotMesh(new THREE.PlaneGeometry(30, 20), MATERIAL_PALETTES.GROUND, false, SPARSE);
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = 5;
    sceneGroupRef.current.add(ground);
    
    // --- Birdbath ---
    const birdbath = new THREE.Group();
    const bathPedestal = createDotMesh(new THREE.CylinderGeometry(0.2, 0.3, 1.2, 16), MATERIAL_PALETTES.LIGHT_SOURCE, false, DENSE);
    bathPedestal.position.y = 0.6;
    const bathBasin = createDotMesh(new THREE.CylinderGeometry(0.5, 0.4, 0.2, 16), MATERIAL_PALETTES.LIGHT_SOURCE, false, DENSE);
    bathBasin.position.y = 1.2;
    const bathWater = createDotMesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 16), MATERIAL_PALETTES.DOOR, false, DENSE);
    bathWater.position.y = 1.25;
    birdbath.add(bathPedestal, bathBasin, bathWater);
    birdbath.position.set(-4.5, 0, 2.5);
    sceneGroupRef.current.add(birdbath);

    const birdbathInteractionMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1.5, 1), new THREE.MeshBasicMaterial({ visible: false }));
    birdbathInteractionMesh.position.copy(birdbath.position);
    birdbathInteractionMesh.position.y = 0.75;
    sceneGroupRef.current.add(birdbathInteractionMesh);

    // --- Dog ---
    const dog = new THREE.Group();
    const dogBody = createDotMesh(new THREE.BoxGeometry(0.8, 0.5, 0.4), MATERIAL_PALETTES.ARTIFACT, false, DENSE);
    dogBody.position.y = 0.45;
    const dogHead = createDotMesh(new THREE.SphereGeometry(0.25, 16, 16), MATERIAL_PALETTES.ARTIFACT, false, DENSE);
    dogHead.position.set(0.4, 0.7, 0);
    const dogTail = createDotMesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), MATERIAL_PALETTES.ARTIFACT, false, DENSE);
    dogTail.name = 'dogTail'; // Name for animation lookup
    dogTail.position.set(-0.6, 0.5, 0); 
    dog.add(dogBody, dogHead, dogTail);
    dog.position.set(5, 0, 3);
    dog.rotation.y = -Math.PI * 3 / 4;
    sceneGroupRef.current.add(dog);

    const dogInteractionMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 1.2), new THREE.MeshBasicMaterial({ visible: false }));
    dogInteractionMesh.position.copy(dog.position);
    dogInteractionMesh.position.y = 0.5;
    dogInteractionMesh.rotation.copy(dog.rotation);
    sceneGroupRef.current.add(dogInteractionMesh);

    // --- Interactions ---
    interactionSystemRef.current.register({
        id: 'doorbell', mesh: doorbellInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
        examineText: "A warm, pulsing beacon beside the dark door.",
        onClick: () => { loadScene(GameState.CORRIDOR); },
        setFlickerEnabled: () => {}
    });
    interactionSystemRef.current.register({
        id: 'address', mesh: addressInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
        examineText: "what does that mean?",
        onClick: () => {},
        setFlickerEnabled: () => {}
    });
    interactionSystemRef.current.register({
        id: 'birdbath', mesh: birdbathInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
        examineText: "nothing to reflect upon.",
        onClick: () => {},
        setFlickerEnabled: () => {}
    });
    interactionSystemRef.current.register({
        id: 'dog', mesh: dogInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
        examineText: "I'm a good boy!",
        onClick: () => {},
        setFlickerEnabled: () => {}
    });
  };

  const setupCorridor = (currentIndex: number) => {
    cameraRef.current.position.set(0, BASE_CAMERA_HEIGHT, 12);
    cameraRef.current.lookAt(0, BASE_CAMERA_HEIGHT, 0);

    const DENSE = 2.5;

    const floor = createDotMesh(new THREE.PlaneGeometry(8, 40), MATERIAL_PALETTES.STRUCTURE, false, DENSE);
    floor.rotation.x = -Math.PI/2;
    floor.position.z = -20;
    sceneGroupRef.current.add(floor);
    
    const ceiling = createDotMesh(new THREE.PlaneGeometry(8, 40), MATERIAL_PALETTES.STRUCTURE, false, DENSE);
    ceiling.rotation.x = Math.PI/2;
    ceiling.position.y = 4.5;
    ceiling.position.z = -20;
    sceneGroupRef.current.add(ceiling);

    const doorConfig = [
        { side: -1, z: -8, state: GameState.ROOM1, desc: "A crimson gateway." },
        { side: 1, z: -8, state: GameState.ROOM2, desc: "A teal portal." },
        { side: -1, z: -16, state: GameState.ROOM3, desc: "A sapphire door." },
        { side: 1, z: -16, state: GameState.ROOM4, desc: "A purple threshold." },
        { side: 0, z: -30, state: GameState.ROOM5, desc: "The emerald end." },
    ];

    doorConfig.forEach((d, i) => {
        const doorGroup = new THREE.Group();
        const doorFrame = createDotMesh(new THREE.BoxGeometry(2, 4, 0.15), MATERIAL_PALETTES.STRUCTURE, false, DENSE);
        const doorSlab = createDotMesh(new THREE.BoxGeometry(1.8, 3.8, 0.1), MATERIAL_PALETTES.DOOR, false, DENSE);
        doorSlab.position.z = 0.05;
        doorGroup.add(doorFrame, doorSlab);
        
        if (d.side === -1) { doorGroup.rotation.y = Math.PI / 2; doorGroup.position.set(-4, 2, d.z); } 
        else if (d.side === 1) { doorGroup.rotation.y = -Math.PI / 2; doorGroup.position.set(4, 2, d.z); } 
        else { doorGroup.position.set(0, 2, d.z); }
        sceneGroupRef.current.add(doorGroup);

        if (i === currentIndex) {
            const handle = createDotMesh(new THREE.SphereGeometry(0.12, 16, 16), MATERIAL_PALETTES.INTERACTIVE, true, 1.0);
            const handleInteraction = new THREE.Mesh(new THREE.SphereGeometry(0.2), new THREE.MeshBasicMaterial({visible: false}));
            
            if(d.side === 0) {
              handle.position.set(0.7, 2, d.z + 0.2);
            } else if (d.side === -1) {
              handle.position.set(-3.8, 2, d.z + 0.7);
            } else {
              handle.position.set(3.8, 2, d.z - 0.7);
            }
            
            handleInteraction.position.copy(handle.position);
            sceneGroupRef.current.add(handle, handleInteraction);

            interactionSystemRef.current.register({
                id: `door_${i}`, mesh: handleInteraction, onHoverStart: () => {}, onHoverEnd: () => {},
                examineText: d.desc,
                onClick: () => loadScene(d.state),
                setFlickerEnabled: () => {}
            });
        }
    });
  };

    const setupRoom1 = () => {
        cameraRef.current.position.set(0.5, BASE_CAMERA_HEIGHT, 5);
        cameraRef.current.lookAt(0, 1.5, 0);

        const roomSize = { width: 12, height: 6, depth: 12 };
        
        const lightPalette = { base: '#ffcccb', accent: '#ffffff' };
        const structPalette = { base: '#4d1a1a', accent: '#8c2e2e' };
        const furnPalette = { base: '#5d1b1b', accent: '#a13c3c' };
        const artPalette = MATERIAL_PALETTES.LIGHT_SOURCE; // Statue is now gold
        const chairPalette = MATERIAL_PALETTES.DOOR; // Chair is now blue


        const pointLight = {
            pos: new THREE.Vector3(0, 2.5, -roomSize.depth / 2 + 0.5),
            color: new THREE.Color(lightPalette.base),
            intensity: 3.5,
            radius: 15.0
        };

        const createLitMesh = (geom: THREE.BufferGeometry, palette: {base: string, accent: string}, isInteractive=false, density=0.8) => {
            return createDotMesh(geom, palette, isInteractive, density, pointLight);
        };
        
        const floor = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.depth), structPalette, false, 0.9);
        floor.rotation.x = -Math.PI / 2;
        const ceiling = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.depth), structPalette, false, 0.9);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.y = roomSize.height;
        const wallBack = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.height), structPalette);
        wallBack.position.set(0, roomSize.height / 2, -roomSize.depth / 2);
        const wallLeft = createLitMesh(new THREE.PlaneGeometry(roomSize.depth, roomSize.height), structPalette);
        wallLeft.rotation.y = Math.PI / 2;
        wallLeft.position.set(-roomSize.width / 2, roomSize.height / 2, 0);
        const wallRight = createLitMesh(new THREE.PlaneGeometry(roomSize.depth, roomSize.height), structPalette);
        wallRight.rotation.y = -Math.PI / 2;
        wallRight.position.set(roomSize.width / 2, roomSize.height / 2, 0);
        sceneGroupRef.current.add(floor, ceiling, wallBack, wallLeft, wallRight);
        
        const windowGroup = new THREE.Group();
        const frameWidth = 3.4;
        const frameHeight = 2.8;
        const frameDepth = 0.2;
        const frame = createLitMesh(new THREE.BoxGeometry(frameWidth, frameHeight, frameDepth), furnPalette);
        const pane = createDotMesh(new THREE.PlaneGeometry(frameWidth - 0.2, frameHeight - 0.2), lightPalette, true, 1.0);
        const mullion = createLitMesh(new THREE.BoxGeometry(0.1, frameHeight, frameDepth + 0.01), furnPalette);
        windowGroup.add(frame, pane, mullion);
        windowGroup.position.set(0, 2.5, -roomSize.depth / 2 + 0.1);
        sceneGroupRef.current.add(windowGroup);

        const chair = new THREE.Group();
        const seat = createLitMesh(new THREE.BoxGeometry(0.8, 0.1, 0.8), chairPalette);
        seat.position.y = 1.0;
        chair.add(seat);
        const legSize: [number, number, number] = [0.1, 1.0, 0.1];
        [[0.35, 0.5, 0.35], [-0.35, 0.5, 0.35], [0.35, 0.5, -0.35], [-0.35, 0.5, -0.35]].forEach(pos => {
            const leg = createLitMesh(new THREE.BoxGeometry(...legSize), chairPalette);
            leg.position.set(pos[0], pos[1], pos[2]);
            chair.add(leg);
        });
        const backSupport = createLitMesh(new THREE.BoxGeometry(0.1, 1.2, 0.1), chairPalette);
        backSupport.position.set(-0.35, 1.6, -0.35);
        const backSupport2 = backSupport.clone();
        backSupport2.position.x = 0.35;
        const backSlat = createLitMesh(new THREE.BoxGeometry(0.8, 0.3, 0.1), chairPalette);
        backSlat.position.set(0, 1.9, -0.35);
        chair.add(backSupport, backSupport2, backSlat);
        chair.position.set(0, 0, -2);
        chair.rotation.y = 0.3;
        sceneGroupRef.current.add(chair);

        const statue = new THREE.Group();
        const pedestal = createLitMesh(new THREE.BoxGeometry(1, 1.2, 1), artPalette);
        pedestal.position.y = 0.6;
        const lowerBody = createLitMesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), artPalette);
        lowerBody.position.y = 1.2 + 0.25;
        const torso = createLitMesh(new THREE.BoxGeometry(0.6, 0.8, 0.6), artPalette);
        torso.position.y = 1.2 + 0.5 + 0.4;
        const head = createLitMesh(new THREE.SphereGeometry(0.3, 16, 16), artPalette);
        head.position.y = 1.2 + 0.5 + 0.8 + 0.3;
        statue.add(pedestal, lowerBody, torso, head);
        statue.position.set(3.5, 0, -3.5);
        statue.rotation.y = -Math.PI / 2.5;
        sceneGroupRef.current.add(statue);
        
        const windowInteractionMesh = new THREE.Mesh(new THREE.BoxGeometry(frameWidth, frameHeight, frameDepth + 0.1), new THREE.MeshBasicMaterial({ visible: false }));
        windowInteractionMesh.position.copy(windowGroup.position);
        sceneGroupRef.current.add(windowInteractionMesh);

        interactionSystemRef.current.register({
            id: 'window', mesh: windowInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "its too dark to see",
            onClick: () => {},
            setFlickerEnabled: () => {}
        });

        const chairInteractionMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.5, 1.2), new THREE.MeshBasicMaterial({visible: false}));
        chairInteractionMesh.position.copy(chair.position);
        chairInteractionMesh.position.y = 1.25;
        sceneGroupRef.current.add(chairInteractionMesh);

        interactionSystemRef.current.register({
            id: 'chair', mesh: chairInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "A seat reserved for a memory.",
            onClick: async () => {
                const newIndex = 1; setRoomIndex(newIndex);
                loadScene(GameState.CORRIDOR, newIndex);
            },
            setFlickerEnabled: () => {}
        });

        const statueInteractionMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.8, 1.2), new THREE.MeshBasicMaterial({visible: false}));
        statueInteractionMesh.position.copy(statue.position);
        statueInteractionMesh.position.y = 1.4;
        statueInteractionMesh.rotation.copy(statue.rotation);
        sceneGroupRef.current.add(statueInteractionMesh);
        interactionSystemRef.current.register({
            id: 'statue', mesh: statueInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "the statue doesn't judge",
            onClick: () => {}, setFlickerEnabled: () => {}
        });
    };

    const setupRoom2 = () => {
        cameraRef.current.position.set(0, BASE_CAMERA_HEIGHT, 6);
        cameraRef.current.lookAt(0, 1.5, 0);
    
        const roomSize = { width: 12, height: 6, depth: 12 };
        const DENSE = 2.0;
    
        const wallPalette = { base: '#004d4d', accent: '#009688' }; // Teal
        const chairBodyPalette = MATERIAL_PALETTES.LIGHT_SOURCE;
        const chairAccentPalette = MATERIAL_PALETTES.ARTIFACT; // Grey
        const lightPalette = { base: '#ff80ab', accent: '#ffc0cb' };
        const framePalette = MATERIAL_PALETTES.INTERACTIVE;

        const pointLight = {
            pos: new THREE.Vector3(0, 2.8, -roomSize.depth / 2 + 0.5),
            color: new THREE.Color(lightPalette.base),
            intensity: 2.0,
            radius: 16.0
        };

        const createLitMesh = (geom: THREE.BufferGeometry, palette: {base: string, accent: string}, isInteractive=false, density=DENSE) => {
            return createDotMesh(geom, palette, isInteractive, density, pointLight);
        };
    
        // --- Room Box ---
        const floor = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.depth), wallPalette);
        floor.rotation.x = -Math.PI / 2;
        const ceiling = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.depth), wallPalette);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.y = roomSize.height;
        const wallBack = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.height), wallPalette);
        wallBack.position.set(0, roomSize.height / 2, -roomSize.depth / 2);
        const wallLeft = createLitMesh(new THREE.PlaneGeometry(roomSize.depth, roomSize.height), wallPalette);
        wallLeft.rotation.y = Math.PI / 2;
        wallLeft.position.set(-roomSize.width / 2, roomSize.height / 2, 0);
        const wallRight = createLitMesh(new THREE.PlaneGeometry(roomSize.depth, roomSize.height), wallPalette);
        wallRight.rotation.y = -Math.PI / 2;
        wallRight.position.set(roomSize.width / 2, roomSize.height / 2, 0);
        sceneGroupRef.current.add(floor, ceiling, wallBack, wallLeft, wallRight);
    
        const windowPane = createDotMesh(new THREE.PlaneGeometry(4, 3), lightPalette, true, DENSE);
        windowPane.position.set(0, 3, -roomSize.depth / 2 + 0.1);
        sceneGroupRef.current.add(windowPane);
    
        const frameL = createDotMesh(new THREE.BoxGeometry(0.1, 2.5, 1.2), framePalette, true, DENSE);
        frameL.position.set(-roomSize.width / 2 + 0.1, 3, -2);
        const frameR = createDotMesh(new THREE.BoxGeometry(0.1, 2.5, 1.2), framePalette, true, DENSE);
        frameR.position.set(roomSize.width / 2 - 0.1, 3, -2);
        sceneGroupRef.current.add(frameL, frameR);

        const createArmchair = () => {
            const chairGroup = new THREE.Group();
            const body = createLitMesh(new THREE.BoxGeometry(1.2, 0.8, 1.2), chairBodyPalette);
            body.position.y = 0.4;
            const back = createLitMesh(new THREE.BoxGeometry(1.2, 1, 0.2), chairBodyPalette);
            back.position.set(0, 1.3, -0.5);
            const armL = createLitMesh(new THREE.BoxGeometry(0.2, 0.5, 1.2), chairAccentPalette);
            armL.position.set(-0.7, 0.8, 0);
            const armR = createLitMesh(new THREE.BoxGeometry(0.2, 0.5, 1.2), chairAccentPalette);
            armR.position.set(0.7, 0.8, 0);
            const pillow = createLitMesh(new THREE.BoxGeometry(0.7, 0.7, 0.2), chairAccentPalette);
            pillow.position.set(0, 1, -0.3);
            chairGroup.add(body, back, armL, armR, pillow);
            return chairGroup;
        };

        const chairL = createArmchair();
        chairL.position.set(-2, 0, 0);
        chairL.rotation.y = 0.3;
        const chairR = createArmchair();
        chairR.position.set(2, 0, 0);
        chairR.rotation.y = -0.3;
        sceneGroupRef.current.add(chairL, chairR);

        const table = createLitMesh(new THREE.BoxGeometry(1, 0.6, 1), chairAccentPalette);
        table.position.y = 0.3;
        sceneGroupRef.current.add(table);

        const chest = new THREE.Group();
        const chestBody = createDotMesh(new THREE.BoxGeometry(0.6, 0.3, 0.4), MATERIAL_PALETTES.FURNITURE, true, DENSE);
        chest.add(chestBody);
        chest.position.set(0, 0.6 + 0.15, 0);
        sceneGroupRef.current.add(chest);

        const chairLInteraction = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2, 1.6), new THREE.MeshBasicMaterial({ visible: false }));
        chairLInteraction.position.copy(chairL.position);
        chairLInteraction.position.y = 1;
        interactionSystemRef.current.register({ id: 'chairL', mesh: chairLInteraction, onHoverStart: () => {}, onHoverEnd: () => {}, onClick: () => {}, examineText: "what is left?", setFlickerEnabled: () => {} });
        sceneGroupRef.current.add(chairLInteraction);

        const chairRInteraction = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2, 1.6), new THREE.MeshBasicMaterial({ visible: false }));
        chairRInteraction.position.copy(chairR.position);
        chairRInteraction.position.y = 1;
        interactionSystemRef.current.register({ id: 'chairR', mesh: chairRInteraction, onHoverStart: () => {}, onHoverEnd: () => {}, onClick: () => {}, examineText: "this is right.", setFlickerEnabled: () => {} });
        sceneGroupRef.current.add(chairRInteraction);

        const chestInteraction = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
        chestInteraction.position.copy(chest.position);
        interactionSystemRef.current.register({
            id: 'chest', mesh: chestInteraction, onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "open sesame",
            onClick: () => {
                const newIndex = 2; setRoomIndex(newIndex);
                loadScene(GameState.CORRIDOR, newIndex);
            },
            setFlickerEnabled: () => {}
        });
        sceneGroupRef.current.add(chestInteraction);
    };

    const setupRoom3 = () => {
        cameraRef.current.position.set(0, 2.5, 6);
        cameraRef.current.lookAt(0, 2, 0);
    
        const roomSize = { width: 14, height: 7, depth: 14 };
    
        const roomPalette = { base: '#0f52ba', accent: '#6593f5' }; // Sapphire
        const windowPalette = { base: '#e0ffff', accent: '#ffffff' }; // Light Cyan
    
        const pointLight = {
            pos: new THREE.Vector3(0, 3.5, -roomSize.depth / 2 + 0.5),
            color: new THREE.Color(windowPalette.base),
            intensity: 4.0,
            radius: 20.0
        };
    
        const createLitMesh = (geom: THREE.BufferGeometry, palette: {base: string, accent: string}, isInteractive=false, density=0.85) => {
            return createDotMesh(geom, palette, isInteractive, density, pointLight);
        };
    
        const floor = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.depth), roomPalette);
        floor.rotation.x = -Math.PI / 2;
        const ceiling = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.depth), roomPalette);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.y = roomSize.height;
        const wallBack = createLitMesh(new THREE.PlaneGeometry(roomSize.width, roomSize.height), roomPalette);
        wallBack.position.set(0, roomSize.height / 2, -roomSize.depth / 2);
        const wallLeft = createLitMesh(new THREE.PlaneGeometry(roomSize.depth, roomSize.height), roomPalette);
        wallLeft.rotation.y = Math.PI / 2;
        wallLeft.position.set(-roomSize.width / 2, roomSize.height / 2, 0);
        const wallRight = createLitMesh(new THREE.PlaneGeometry(roomSize.depth, roomSize.height), roomPalette);
        wallRight.rotation.y = -Math.PI / 2;
        wallRight.position.set(roomSize.width / 2, roomSize.height / 2, 0);
        sceneGroupRef.current.add(floor, ceiling, wallBack, wallLeft, wallRight);
        
        const windowPane = createDotMesh(new THREE.PlaneGeometry(3.5, 3.5), windowPalette, true, 1.0);
        windowPane.position.set(0, 3.5, -roomSize.depth / 2 + 0.1);
        sceneGroupRef.current.add(windowPane);
    
        const stairs = new THREE.Group();
        const stepCount = 10;
        const stepWidth = 2.5;
        const stepHeight = 0.3;
        const stepDepth = 0.7;
        for (let i = 0; i < stepCount; i++) {
            const step = createLitMesh(new THREE.BoxGeometry(stepWidth, stepHeight, stepDepth), roomPalette);
            step.position.set(
                -roomSize.width / 2 + stepWidth,
                (i * stepHeight) + (stepHeight / 2),
                (i * stepDepth) - 3
            );
            stairs.add(step);
        }
        sceneGroupRef.current.add(stairs);
        
        const bottomStep = stairs.children[0];
        const stairsInteractionMesh = new THREE.Mesh(new THREE.BoxGeometry(stepWidth, stepHeight, stepDepth), new THREE.MeshBasicMaterial({visible: false}));
        stairsInteractionMesh.position.copy(bottomStep.position);
        sceneGroupRef.current.add(stairsInteractionMesh);
    
        interactionSystemRef.current.register({
            id: 'stairs', mesh: stairsInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "going up?",
            onClick: () => { loadScene(GameState.CITY_VIEW); },
            setFlickerEnabled: () => {}
        });
        
        const windowInteractionMesh = new THREE.Mesh(new THREE.BoxGeometry(3.5, 3.5, 0.2), new THREE.MeshBasicMaterial({ visible: false }));
        windowInteractionMesh.position.copy(windowPane.position);
        sceneGroupRef.current.add(windowInteractionMesh);

        interactionSystemRef.current.register({
            id: 'window3',
            mesh: windowInteractionMesh,
            onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "CAN'T YOU SEE?",
            onClick: () => {},
            setFlickerEnabled: () => {}
        });
    };

    const setupCityView = () => {
        cameraRef.current.position.set(0, BASE_CAMERA_HEIGHT, 8);
        cameraRef.current.lookAt(0, 2, 0);
    
        const streetPalette = { base: '#1a1a1a', accent: '#4d4d4d' };
        const buildingPalette = MATERIAL_PALETTES.HUMANOID; // Purple
        const lightPolePalette = MATERIAL_PALETTES.ARTIFACT; // Grey
        const trafficLightPalette = { base: '#00ff00', accent: '#ffffff' }; // Green light
        const crosswalkPalette = { base: '#eeeeee', accent: '#ffffff' };
    
        const street = createDotMesh(new THREE.PlaneGeometry(20, 40), streetPalette, false, 0.9);
        street.rotation.x = -Math.PI / 2;
        sceneGroupRef.current.add(street);
    
        for (let i = -4; i <= 4; i++) {
            const stripe = createDotMesh(new THREE.BoxGeometry(1.5, 0.05, 8), crosswalkPalette, false, 1.0);
            stripe.position.set(i * 2, 0.03, -2);
            sceneGroupRef.current.add(stripe);
        }
    
        const createBuilding = (pos: THREE.Vector3, size: THREE.Vector3) => {
            const building = createDotMesh(new THREE.BoxGeometry(size.x, size.y, size.z), buildingPalette, false, 0.95);
            building.position.set(pos.x, size.y / 2, pos.z);
            return building;
        };
        sceneGroupRef.current.add(createBuilding(new THREE.Vector3(-8, 25, -10), new THREE.Vector3(8, 25, 12)));
        sceneGroupRef.current.add(createBuilding(new THREE.Vector3(10, 35, -12), new THREE.Vector3(10, 35, 15)));
        
        const trafficLightGroup = new THREE.Group();
        const pole = createDotMesh(new THREE.CylinderGeometry(0.15, 0.15, 6, 12), lightPolePalette, false, 1.0);
        pole.position.y = 3;
        const arm = createDotMesh(new THREE.BoxGeometry(4, 0.2, 0.2), lightPolePalette, false, 1.0);
        arm.position.set(-2, 5.5, 0);
        const lightBox = createDotMesh(new THREE.BoxGeometry(0.5, 1.2, 0.5), lightPolePalette, false, 1.0);
        lightBox.position.set(-4, 5.5, 0);
        
        const greenLight = createDotMesh(new THREE.SphereGeometry(0.2, 16, 16), trafficLightPalette, true, 1.0);
        greenLight.position.set(-4, 5.2, 0);
    
        trafficLightGroup.add(pole, arm, lightBox, greenLight);
        trafficLightGroup.position.set(5, 0, -8);
        trafficLightGroup.rotation.y = -0.2;
        sceneGroupRef.current.add(trafficLightGroup);
    
        const lightInteractionMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5), new THREE.MeshBasicMaterial({ visible: false }));
        lightInteractionMesh.position.copy(greenLight.position);
        trafficLightGroup.add(lightInteractionMesh);
        
        interactionSystemRef.current.register({
            id: 'traffic_light', mesh: lightInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "red means stop, green means GO!",
            onClick: () => {
                const newIndex = 3; 
                setRoomIndex(newIndex);
                loadScene(GameState.CORRIDOR, newIndex);
            },
            setFlickerEnabled: () => {}
        });
    };

    const setupRoom4 = () => {
        cameraRef.current.position.set(0, 1.8, 6);
        cameraRef.current.lookAt(0, 1.5, 0);
    
        const benchPalette = { base: '#2c002c', accent: '#5a2d5a' };
        const humanoidPalette = MATERIAL_PALETTES.HUMANOID;
    
        const pointLight = {
            pos: new THREE.Vector3(0, 3, 4),
            color: new THREE.Color('#e0c0ff'),
            intensity: 2.0,
            radius: 15.0
        };
    
        const createLitMesh = (geom: THREE.BufferGeometry, palette: {base: string, accent: string}, isInteractive=false, density=1.0) => {
            return createDotMesh(geom, palette, isInteractive, density, pointLight);
        };
    
        const benchGroup = new THREE.Group();
        const seat = createLitMesh(new THREE.BoxGeometry(4, 0.2, 1.2), benchPalette);
        seat.position.y = 0.9;
        
        const legGeo = new THREE.BoxGeometry(0.2, 0.9, 0.2);
        const legPositions = [
            {x: -1.8, z: 0.4}, {x: 1.8, z: 0.4},
            {x: -1.8, z: -0.4}, {x: 1.8, z: -0.4}
        ];
        legPositions.forEach(pos => {
            const leg = createLitMesh(legGeo, benchPalette);
            leg.position.set(pos.x, 0.45, pos.z);
            benchGroup.add(leg);
        });
        
        benchGroup.add(seat);
        sceneGroupRef.current.add(benchGroup);
    
        const humanoidGroup = new THREE.Group();
        humanoidGroup.position.y = 0.1; 
    
        const torso = createLitMesh(new THREE.BoxGeometry(0.8, 1.0, 0.5), humanoidPalette);
        torso.position.y = 1.4;
    
        const head = createLitMesh(new THREE.SphereGeometry(0.3, 24, 24), humanoidPalette, true);
        head.position.y = 2.25;
    
        const thighL = createLitMesh(new THREE.BoxGeometry(0.3, 0.8, 0.3), humanoidPalette);
        thighL.position.set(-0.25, 1.0, 0.4);
        thighL.rotation.x = Math.PI / 2;
        const shinL = createLitMesh(new THREE.BoxGeometry(0.25, 0.8, 0.25), humanoidPalette);
        shinL.position.set(-0.25, 0.4, 0.75);
        
        const thighR = thighL.clone();
        thighR.position.x = 0.25;
        const shinR = shinL.clone();
        shinR.position.x = 0.25;
    
        const upperArmL = createLitMesh(new THREE.BoxGeometry(0.25, 0.8, 0.25), humanoidPalette);
        upperArmL.position.set(-0.525, 1.5, -0.1);
        const lowerArmL = createLitMesh(new THREE.BoxGeometry(0.2, 0.8, 0.2), humanoidPalette);
        lowerArmL.position.set(-0.525, 1.2, 0.4);
        lowerArmL.rotation.x = -Math.PI / 3;
    
        const upperArmR = upperArmL.clone();
        upperArmR.position.x = 0.525;
        const lowerArmR = lowerArmL.clone();
        lowerArmR.position.x = 0.525;
    
        humanoidGroup.add(torso, head, thighL, shinL, thighR, shinR, upperArmL, lowerArmL, upperArmR, lowerArmR);
        sceneGroupRef.current.add(humanoidGroup);
    
        const headWorldPos = new THREE.Vector3();
        head.getWorldPosition(headWorldPos);
    
        const headInteractionMesh = new THREE.Mesh(new THREE.SphereGeometry(0.4), new THREE.MeshBasicMaterial({ visible: false }));
        headInteractionMesh.position.copy(headWorldPos);
        sceneGroupRef.current.add(headInteractionMesh);
    
        interactionSystemRef.current.register({
            id: 'humanoid_head',
            mesh: headInteractionMesh, onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "i know you are but what am I?",
            onClick: () => {
                const newIndex = 4;
                setRoomIndex(newIndex);
                loadScene(GameState.CORRIDOR, newIndex);
            },
            setFlickerEnabled: () => {}
        });
    };

    const setupRoom5 = () => {
        cameraRef.current.position.set(0, 2.5, 10);
        cameraRef.current.lookAt(0, 2, 0);
        
        const floor = createDotMesh(new THREE.PlaneGeometry(25, 25), MATERIAL_PALETTES.DOOR, false, 0.8);
        floor.rotation.x = -Math.PI / 2;
        const ceiling = createDotMesh(new THREE.PlaneGeometry(25, 25), MATERIAL_PALETTES.DOOR, false, 0.9);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.y = 7;
        sceneGroupRef.current.add(floor, ceiling);
        
        const blackboard = createDotMesh(new THREE.PlaneGeometry(10, 4), MATERIAL_PALETTES.BLACKBOARD, true, 1.0);
        blackboard.position.set(0, 3.5, -12.3);
        sceneGroupRef.current.add(blackboard);

        interactionSystemRef.current.register({
            id: 'blackboard', mesh: blackboard, onHoverStart: () => {}, onHoverEnd: () => {},
            examineText: "visuals ending",
            onClick: () => loadScene(GameState.ENDING),
            setFlickerEnabled: () => {}
        });

        const createStudentDesk = () => {
            const group = new THREE.Group();
            const deskPalette = MATERIAL_PALETTES.FURNITURE;
            
            const desktop = createDotMesh(new THREE.BoxGeometry(1.2, 0.05, 0.6), deskPalette, false, 0.9);
            desktop.position.y = 0.7;

            const legGeo = new THREE.BoxGeometry(0.05, 0.7, 0.05);
            const legPositions = [
                { x: -0.55, z: 0.25 },
                { x: 0.55, z: 0.25 },
                { x: -0.55, z: -0.25 },
                { x: 0.55, z: -0.25 },
            ];
            
            legPositions.forEach(pos => {
                const leg = createDotMesh(legGeo, deskPalette, false, 0.9);
                leg.position.set(pos.x, 0.35, pos.z);
                group.add(leg);
            });

            group.add(desktop);
            return group;
        };

        const deskPositions = [
            { x: -4, z: 2, rotY: 0.1 },
            { x: 4, z: 2, rotY: -0.1 },
            { x: -4, z: -2, rotY: 0.2 },
            { x: 4, z: -2, rotY: -0.2 },
            { x: 0, z: 4, rotY: 0 },
        ];

        deskPositions.forEach((pos, i) => {
            const desk = createStudentDesk();
            desk.position.set(pos.x, 0, pos.z);
            desk.rotation.y = pos.rotY;
            sceneGroupRef.current.add(desk);

            if (i === 3) {
                const kilroyInteractionMesh = new THREE.Mesh(
                    new THREE.BoxGeometry(1.4, 1.0, 0.8), 
                    new THREE.MeshBasicMaterial({ visible: false })
                );
                kilroyInteractionMesh.position.copy(desk.position);
                kilroyInteractionMesh.position.y = 0.5;
                kilroyInteractionMesh.rotation.copy(desk.rotation);
                sceneGroupRef.current.add(kilroyInteractionMesh);

                interactionSystemRef.current.register({
                    id: 'kilroy_desk',
                    mesh: kilroyInteractionMesh,
                    onHoverStart: () => {},
                    onHoverEnd: () => {},
                    onClick: () => {},
                    examineText: "KILROY was here",
                    setFlickerEnabled: () => {}
                });
            }
        });
    };

    const setupEnding = () => {
        cameraRef.current.position.set(0, 6, 20);
        cameraRef.current.lookAt(0, 3, 0);
    
        const pointLight = {
            pos: new THREE.Vector3(0, 10, 15),
            color: new THREE.Color('#ffffff'),
            intensity: 2.5,
            radius: 50.0
        };
    
        const createLitMesh = (geom: THREE.BufferGeometry, palette: {base: string, accent: string}, isInteractive = false, density = 1.0) => {
            return createDotMesh(geom, palette, isInteractive, density, pointLight);
        };
    
        const ground = createLitMesh(new THREE.PlaneGeometry(80, 80), MATERIAL_PALETTES.BLACKBOARD, false, 1.0);
        ground.rotation.x = -Math.PI / 2;
        sceneGroupRef.current.add(ground);
    
        const octopus = new THREE.Group();
        const octopusPalette = MATERIAL_PALETTES.ARTIFACT;
        const eyePalette = { base: '#c73e3e', accent: '#ff7777' };
    
        const head = createLitMesh(new THREE.SphereGeometry(3, 48, 48), octopusPalette, false, 1.0);
        head.scale.set(1, 0.8, 1);
        head.position.y = 3;
        octopus.add(head);
    
        const eyeGeo = new THREE.SphereGeometry(0.35, 16, 16);
        const eyeL = createLitMesh(eyeGeo, eyePalette);
        eyeL.position.set(-1, 3.5, 2.5);
        const eyeR = createLitMesh(eyeGeo, eyePalette);
        eyeR.position.set(1, 3.5, 2.5);
        octopus.add(eyeL, eyeR);
    
        const numTentacles = 8;
        const tentacleSegments = 30;
        const tentacleBaseRadius = 2.8;
        const tentacleLength = 10.0;
    
        for (let i = 0; i < numTentacles; i++) {
            const tentacleAngle = (i / numTentacles) * Math.PI * 2;
            for (let j = 0; j < tentacleSegments; j++) {
                const progress = j / (tentacleSegments - 1);
                const radius = 0.6 * (1.0 - progress * 0.9);
                const segment = createLitMesh(new THREE.SphereGeometry(radius, 8, 8), octopusPalette, false, 1.0);
    
                const horizontalDist = tentacleBaseRadius + progress * tentacleLength;
                const y = 0.5 + Math.sin(progress * Math.PI * 0.5) * 1.5 * (1-progress);
                const curl = Math.sin(progress * Math.PI * 2.5) * 4.0 * (1.0 - progress);
                
                const mainAngle = tentacleAngle + (i % 2) * 0.2;
                const curlAngle = mainAngle + Math.PI / 2;
                
                const x = Math.cos(mainAngle) * horizontalDist + Math.cos(curlAngle) * curl;
                const z = Math.sin(mainAngle) * horizontalDist + Math.sin(curlAngle) * curl;
    
                segment.position.set(x, y, z);
                octopus.add(segment);
            }
        }
        sceneGroupRef.current.add(octopus);
        
        const headInteractionMesh = new THREE.Mesh(new THREE.SphereGeometry(3.2, 32, 32), new THREE.MeshBasicMaterial({ visible: false }));
        headInteractionMesh.position.copy(head.position);
        octopus.add(headInteractionMesh);

        interactionSystemRef.current.register({
            id: 'octopus_head',
            mesh: headInteractionMesh,
            onHoverStart: () => {},
            onHoverEnd: () => {},
            onClick: handleResetGame,
            examineText: "The end is the beginning.",
            setFlickerEnabled: () => {}
        });

        const debrisGeometries = [
            new THREE.TorusKnotGeometry(0.8, 0.1, 64, 8),
            new THREE.IcosahedronGeometry(0.5, 0),
            new THREE.TorusGeometry(0.5, 0.1, 8, 16),
        ];
    
        for (let i = 0; i < 20; i++) {
            const geo = debrisGeometries[i % debrisGeometries.length];
            const debris = createDotMesh(geo, MATERIAL_PALETTES.HUMANOID, false, 0.3 + Math.random() * 0.4); 
            
            debris.position.set(
                (Math.random() - 0.5) * 50,
                (Math.random() * 15) + 1,
                (Math.random() - 0.5) * 50 - 15
            );
            debris.rotation.set(
                Math.random() * Math.PI * 2,
                Math.random() * Math.PI * 2,
                Math.random() * Math.PI * 2
            );
            sceneGroupRef.current.add(debris);
        }
    
        setShowEnding(true);
    };

  const handleStart = () => { 
    setGameStarted(true); 
    setShowTutorial(true);
    canvasRef.current?.requestPointerLock(); 
  };
  const handleResetGame = () => {
    document.exitPointerLock();
    setShowEnding(false);
    setGameStarted(false);
    setRoomIndex(0);
    // Directly setting title door avoids transition logic issues on first load
    setGameState(GameState.TITLE_DOOR); 
    loadScene(GameState.TITLE_DOOR);
  };

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden bg-black select-none font-serif ${!gameStarted ? 'cursor-default' : 'cursor-none'}`}>
      <canvas ref={canvasRef} className="w-full h-full" />
      
      <div className={`absolute inset-0 z-50 flex flex-col items-center justify-center bg-black cursor-default overflow-hidden transition-opacity duration-1000 ease-in-out ${gameStarted ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
        <div className="absolute inset-0 opacity-20 pointer-events-none">
            <div className="absolute top-1/4 left-1/4 w-1 h-1 bg-white rounded-full animate-pulse"></div>
            <div className="absolute top-3/4 left-1/2 w-1 h-1 bg-[#ffd600] rounded-full animate-ping"></div>
            <div className="absolute top-1/3 left-2/3 w-1 h-1 bg-red-500 rounded-full animate-pulse delay-700"></div>
        </div>

        <div className="relative z-10 text-center flex flex-col items-center gap-4">
            <h2 className="text-4xl tracking-[0.8em] opacity-80" style={{ color: MATERIAL_PALETTES.STRUCTURE.accent, textShadow: `0 0 20px ${MATERIAL_PALETTES.STRUCTURE.accent}88`, animation: 'pulse-slow 8s infinite' }}>
                { "LIGHT DEEDS".split("").map((char, i) => (
                    <span key={i} className="inline-block transition-opacity duration-200" style={{ animation: `flicker ${4.0 + Math.random() * 4.0}s infinite alternate` }}>
                        {char === " " ? "\u00A0" : char}
                    </span>
                ))}
            </h2>
            
            <div className="flex flex-col gap-2 mt-2">
                <h1 className="text-3xl tracking-[0.5em] opacity-90" style={{color: MATERIAL_PALETTES.INTERACTIVE.base}}>
                    { "DO YOU HAVE".split("").map((char, i) => (
                        <span key={i} className="inline-block" style={{ animation: `flicker ${5.0 + Math.random() * 5.0}s infinite alternate-reverse` }}>
                            {char === " " ? "\u00A0" : char}
                        </span>
                    ))}
                </h1>
                <h1 className="text-3xl tracking-[0.5em] opacity-90" style={{color: MATERIAL_PALETTES.INTERACTIVE.base}}>
                    { "ROOM FOR TIME?".split("").map((char, i) => (
                        <span key={i} className="inline-block" style={{ animation: `flicker ${6.0 + Math.random() * 5.0}s infinite alternate` }}>
                            {char === " " ? "\u00A0" : char}
                        </span>
                    ))}
                </h1>
            </div>

            <button 
                onClick={handleStart}
                disabled={gameStarted}
                className="mt-16 group relative px-16 py-4 overflow-hidden border rounded-full transition-all hover:bg-[#c73e3e]/10 active:scale-95 disabled:opacity-0"
                style={{ borderColor: `${MATERIAL_PALETTES.STRUCTURE.accent}4d`}}
            >
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#c73e3e]/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-[2000ms]"></div>
                <span className="text-xl tracking-[0.6em] opacity-80 group-hover:opacity-100 flex gap-2" style={{color: MATERIAL_PALETTES.STRUCTURE.accent}}>
                    { "ENTER".split("").map((char, i) => (
                        <span key={i} className="inline-block" style={{ animation: `flicker ${4.5 + Math.random() * 5.0}s infinite alternate` }}>
                            {char}
                        </span>
                    ))}
                </span>
            </button>
        </div>
        
        <style>{`
            @keyframes flicker {
                0% { opacity: 0.3; filter: blur(1.5px); }
                50% { opacity: 0.9; filter: blur(0px); }
                100% { opacity: 0.4; filter: blur(2px); }
            }
            @keyframes spin-slow {
                from { transform: rotate(0deg); }
                to { transform: rotate(360deg); }
            }
            @keyframes pulse-slow {
                0%, 100% { opacity: 0.6; filter: brightness(0.9); }
                50% { opacity: 1.0; filter: brightness(1.1); }
            }
            .animate-spin-slow {
                animation: spin-slow 18s linear infinite;
            }
        `}</style>
      </div>

      {gameStarted && (
        <>
            {showTutorial && (
                <div className="absolute top-1/3 left-1/2 -translate-x-1/2 z-20 bg-black/50 px-6 py-3 rounded-lg border border-white/10 animate-pulse">
                    <p className="text-lg tracking-[0.3em]" style={{color: MATERIAL_PALETTES.INTERACTIVE.base, textShadow: `0 0 10px ${MATERIAL_PALETTES.INTERACTIVE.base}`}}>
                        PRESS [E] TO VIEW CONTROLS
                    </p>
                </div>
            )}
            {examineTooltip && (
                <div className="absolute bottom-12 left-1/2 -translate-x-1/2 bg-black/70 border border-white/10 px-10 py-5 rounded-2xl backdrop-blur-xl transition-all duration-700 animate-in fade-in slide-in-from-bottom-6">
                    <p className="font-serif italic text-xl tracking-wider" style={{color: MATERIAL_PALETTES.INTERACTIVE.base}}>{examineTooltip}</p>
                </div>
            )}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
                {isHovering ? (
                <div className="flex flex-col items-center justify-center">
                    <div className="relative w-14 h-14">
                        <div className="absolute inset-0 border rounded-full animate-ping opacity-30" style={{borderColor: MATERIAL_PALETTES.INTERACTIVE.base}}></div>
                        <div className="absolute inset-1 border rounded-full animate-spin-slow opacity-50" style={{borderColor: MATERIAL_PALETTES.INTERACTIVE.base}}></div>
                        <div className="absolute inset-[24px] w-3 h-3 rounded-full" style={{backgroundColor: MATERIAL_PALETTES.INTERACTIVE.base, boxShadow: `0 0 15px ${MATERIAL_PALETTES.INTERACTIVE.base}`}}></div>
                    </div>
                </div>
                ) : ( <div className="w-1.5 h-1.5 bg-white/20 rounded-full" /> )}
            </div>

            <div className={`absolute bottom-8 right-0 z-10 bg-black/50 backdrop-blur-sm p-4 rounded-l-md transition-transform duration-300 ease-in-out ${isControlsVisible ? 'translate-x-0' : 'translate-x-full'}`}>
                <div className="text-white/40 text-[10px] uppercase tracking-[0.4em] font-serif space-y-2 text-right pr-4">
                    <p>W/S — Tread the fiber void</p>
                    <p>A/D — Turn through time</p>
                    <p>Mouse — Gaze into time</p>
                    <p>L-Click — Grasp the essence</p>
                    <p>R-Click — Interpret the light</p>
                    <p>E — Toggle Controls</p>
                </div>
            </div>
        </>
      )}

      {showEnding && (
           <div className="absolute inset-0 z-50 flex flex-col items-center justify-start pt-20 bg-transparent overflow-hidden animate-in fade-in duration-[5000ms] pointer-events-none">
                <h2 className="text-8xl tracking-[0.8em] text-white opacity-90 font-serif" style={{ textShadow: '0 0 30px #ffffff' }}>
                    FIN.
                </h2>
           </div>
      )}
    </div>
  );
};

export default App;
