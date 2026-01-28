
import * as THREE from 'three';
import { CONFIG } from '../constants';

export class TransitionController {
  private transitionProgress: number = 0;
  private materials: Set<THREE.ShaderMaterial> = new Set();
  private sceneRoot: THREE.Group | null = null;
  private isTransitioning: boolean = false;

  registerMaterial(mat: THREE.ShaderMaterial) {
    this.materials.add(mat);
  }

  setSceneRoot(root: THREE.Group) {
    this.sceneRoot = root;
  }

  async startCollapse(): Promise<void> {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

    const duration = CONFIG.transitionDuration;
    const start = performance.now();

    return new Promise((resolve) => {
      const animate = (time: number) => {
        const elapsed = time - start;
        const progress = Math.min(elapsed / duration, 1);
        
        this.updateUniforms(progress);
        
        // Physical "flip the table" rotation
        if (this.sceneRoot) {
          this.sceneRoot.rotation.x = -progress * Math.PI * 0.4;
          this.sceneRoot.position.y = -progress * 5.0;
        }

        if (progress < 1) {
          requestAnimationFrame(animate);
        } else {
          this.isTransitioning = false;
          resolve();
        }
      };
      requestAnimationFrame(animate);
    });
  }

  async startReform(): Promise<void> {
    this.isTransitioning = true;
    const duration = CONFIG.transitionDuration;
    const start = performance.now();

    return new Promise((resolve) => {
      const animate = (time: number) => {
        const elapsed = time - start;
        const progress = 1 - Math.min(elapsed / duration, 1);
        
        this.updateUniforms(progress);

        if (this.sceneRoot) {
            this.sceneRoot.rotation.x = -progress * Math.PI * 0.4;
            this.sceneRoot.position.y = -progress * 5.0;
        }

        if (progress > 0) {
          requestAnimationFrame(animate);
        } else {
          this.isTransitioning = false;
          resolve();
        }
      };
      requestAnimationFrame(animate);
    });
  }

  private updateUniforms(progress: number) {
    this.transitionProgress = progress;
    this.materials.forEach(mat => {
      if (mat.uniforms && mat.uniforms.uTransitionProgress) {
        mat.uniforms.uTransitionProgress.value = progress;
      }
    });
  }

  reset() {
    this.updateUniforms(0);
    if (this.sceneRoot) {
        this.sceneRoot.rotation.set(0, 0, 0);
        this.sceneRoot.position.set(0, 0, 0);
    }
  }
}
