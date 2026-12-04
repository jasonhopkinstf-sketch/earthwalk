// The camera at the roadside has a long lens on (player.js, film). A label that is drawn "the same size on
// screen however far off" is in truth so much of the picture's height at the lens the game usually has, and
// through a long lens it would fill the screen. This keeps such labels the size they always are.

/** `k`: how much narrower than usual the camera's lens is just now (1 as a rule; a long lens is less). */
export const lens = { k: 1 };

/** A sprite of a fixed size on screen (sizeAttenuation: false) keeps that size through any lens. Call it once its scale is set. */
export function keepSize(sprite) {
  const w = sprite.scale.x, h = sprite.scale.y;
  let was = 1;
  sprite.onBeforeRender = () => {
    if (Math.abs(lens.k - was) < 1e-4) return;
    was = lens.k;
    sprite.scale.set(w * was, h * was, 1);
    sprite.updateMatrixWorld();
  };
  return sprite;
}
