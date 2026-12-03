/**
 * Creates the Phaser game for the practice sandbox inside `parent`. Matter
 * runs with autoUpdate off: the scene steps it at a fixed rate itself.
 */
import * as Phaser from 'phaser';
import { SOLVER } from '../config/physics';
import type { SandboxBridge } from './bridge';
import { SandboxScene, VIEW, type SandboxSceneData } from './sandbox/SandboxScene';

export function createSandboxGame(parent: HTMLElement, bridge: SandboxBridge): Phaser.Game {
  // Render at device resolution and zoom the camera, so ink stays crisp on
  // high-DPI screens while the world keeps its 960×540 coordinates.
  const zoom = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: VIEW.width * zoom,
    height: VIEW.height * zoom,
    backgroundColor: '#F5F0E6',
    banner: false,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
    // Keys only while the game has focus, so the rest of the page keeps working.
    input: { keyboard: { target: parent } },
    physics: {
      default: 'matter',
      matter: { gravity: { x: 0, y: 1 }, autoUpdate: false, ...SOLVER },
    },
  });
  const data: SandboxSceneData = { bridge, zoom };
  game.scene.add(SandboxScene.KEY, SandboxScene, true, data);
  return game;
}
