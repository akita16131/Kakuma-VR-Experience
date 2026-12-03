import type { ExerciseDefinition } from './types';
import { WELD_PLATE, WELD_TEE } from './welding';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type AnyExercise = ExerciseDefinition<any, any, any, any>;
/* eslint-enable @typescript-eslint/no-explicit-any */

const REGISTRY: AnyExercise[] = [WELD_TEE, WELD_PLATE];

export function registerExercise(def: AnyExercise) {
  if (!REGISTRY.some((d) => d.id === def.id)) REGISTRY.push(def);
}
export function exercises(): AnyExercise[] {
  return REGISTRY;
}
export function exerciseById(id: string): AnyExercise | undefined {
  return REGISTRY.find((d) => d.id === id);
}
export function skillsOf(id: string): string[] {
  return exerciseById(id)?.skills ?? [];
}
