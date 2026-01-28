
import * as THREE from 'three';
import { Interactable } from '../types';

export class InteractionSystem {
  private interactables: Map<string, Interactable> = new Map();
  private raycaster: THREE.Raycaster = new THREE.Raycaster();
  private currentHover: Interactable | null = null;

  constructor() {
    this.raycaster.far = 50;
  }

  register(interactable: Interactable) {
    this.interactables.set(interactable.id, interactable);
  }

  clear() {
    this.interactables.clear();
    this.currentHover = null;
  }

  update(camera: THREE.Camera) {
    // FIX: THREE.Raycaster.setFromCamera expects a THREE.Vector2, not a plain object.
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    
    const meshes = Array.from(this.interactables.values()).map(i => i.mesh);
    const intersects = this.raycaster.intersectObjects(meshes, true);

    if (intersects.length > 0) {
      const mesh = intersects[0].object;
      const interactable = Array.from(this.interactables.values()).find(i => {
          if (i.mesh === mesh) return true;
          let found = false;
          i.mesh.traverse(child => { if(child === mesh) found = true; });
          return found;
      });
      
      if (interactable && interactable !== this.currentHover) {
        this.currentHover?.onHoverEnd();
        this.currentHover = interactable;
        this.currentHover.onHoverStart();
      }
    } else {
      if (this.currentHover) {
        this.currentHover.onHoverEnd();
        this.currentHover = null;
      }
    }
  }

  click() {
    if (this.currentHover) {
      this.currentHover.onClick();
    }
  }

  getCurrentHover(): Interactable | null {
      return this.currentHover;
  }

  isHovering(): boolean {
    return this.currentHover !== null;
  }
}