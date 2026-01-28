
import { GameConfig } from './types';

export const CONFIG: GameConfig = {
  dotDensity: 1.2, 
  flickerInterval: 10000, 
  transitionDuration: 2500, 
  palette: {
    base: '#1a1a2e',
    accent: '#ffd600',
    interactive: '#ffd600',
  }
};

// --- Restored vibrant palette for distinct materials ---
export const MATERIAL_PALETTES = {
  GROUND:      { base: '#4d2a0d', accent: '#a1662e' }, // Deep, warm earth tones
  STRUCTURE:   { base: '#6e1a1a', accent: '#c73e3e' }, // Red walls
  VEGETATION:  { base: '#1a4d23', accent: '#3a8c4e' }, // Green bushes
  LIGHT_SOURCE:{ base: '#ffb300', accent: '#ffecb3' }, // Gold light
  DOOR:        { base: '#0d2a4d', accent: '#2e66a1' }, // Blue door
  INTERACTIVE: { base: '#ffd600', accent: '#ffffff' }, // High-contrast interactive elements
  FURNITURE:   { base: '#5d4037', accent: '#a1887f' },
  ARTIFACT:    { base: '#424242', accent: '#e0e0e0' }, // Kept neutral for contrast
  HUMANOID:    { base: '#4a004a', accent: '#c07dff' }, // Kept unique for emphasis
  BLACKBOARD:  { base: '#111111', accent: '#333333' }, // Near black
};