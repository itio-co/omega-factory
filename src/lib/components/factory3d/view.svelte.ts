import { TIME_LEVELS, viewKey, type TimeLevel } from '../../game/model/time';

/**
 * The view coordinate shared by the World map and the board: (space level x time level), plus the physical-time
 * scrubber position (seconds into the period). Discrete time levels on the selector; the scrubber is continuous.
 */
class ViewCoord {
  space = $state('world');
  time = $state<TimeLevel>('day');
  /** 0..1 through the current time period (continuous scrubber). */
  at = $state(1);
  playing = $state(false);
  /** Simulation speed multiplier (×1, ×2, ×4, ×8) from the time bar; belt items move faster with it, capped. */
  speed = $state(1);
  get key() {
    return viewKey({ space: this.space, time: this.time });
  }
  get levelName() {
    return TIME_LEVELS.find((l) => l.id === this.time)!.name;
  }
}
export const view = new ViewCoord();
