
import * as THREE from 'three';

export enum GameState {
  TITLE_DOOR = 'TITLE_DOOR',
  CORRIDOR = 'CORRIDOR',
  ROOM1 = 'ROOM1',
  ROOM2 = 'ROOM2',
  ROOM3 = 'ROOM3',
  CITY_VIEW = 'CITY_VIEW',
  ROOM4 = 'ROOM4',
  ROOM5 = 'ROOM5',
  ENDING = 'ENDING'
}

export interface GameConfig {
  dotDensity: number;
  flickerInterval: number;
  transitionDuration: number;
  palette: {
    base: string;
    accent: string;
    interactive: string;
  };
}

export interface Interactable {
  id: string;
  mesh: THREE.Object3D;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onClick: () => void;
  setFlickerEnabled: (enabled: boolean) => void;
  examineText?: string;
}
