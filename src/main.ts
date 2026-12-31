import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, GRAVITY_Y } from './config/gameConfig';
import { BootScene } from './scenes/BootScene';
import { CharacterSelectScene } from './scenes/CharacterSelectScene';
import { GameScene } from './scenes/GameScene';
import { TitleScene } from './scenes/TitleScene';
import { UIScene } from './scenes/UIScene';
import { touchControls } from './input/TouchControls';
import { virtualInput } from './input/VirtualInput';
import { multiplayerClient } from './net/MultiplayerClient';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#0b1324',
  pixelArt: true,
  roundPixels: false,
  antialias: false,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: GRAVITY_Y },
      fps: 120,
      fixedStep: true,
      tileBias: 36,
      debug: false
    }
  },
  scene: [BootScene, TitleScene, CharacterSelectScene, GameScene, UIScene]
};

const game = new Phaser.Game(config);

touchControls.install();
game.events.on(Phaser.Core.Events.PRE_STEP, () => virtualInput.poll());

// Dev server or ?debug: expose internals for the browser console and the end-to-end tests.
if (import.meta.env.DEV || new URLSearchParams(window.location.search).has('debug')) {
  Object.assign(window, { __HOTFR__: { game, multiplayerClient, virtualInput } });
}
