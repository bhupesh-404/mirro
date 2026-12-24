import type { AiJobType } from '../../../../api';
import type { AiFeature } from './aiFeature';
import { cluster } from './cluster';
import { critique } from './critique';
import { diagram } from './diagram';
import { summary } from './summary';

/** Every AI feature, in the order the panel shows them. To add one, write its file and list it here. */
const AI_FEATURES: Record<AiJobType, AiFeature> = { cluster, summary, critique, diagram };

const features = Object.values(AI_FEATURES);

/** The panel's sections, each with its features. */
export const AI_SECTIONS: ReadonlyArray<{ title: string; features: AiFeature[] }> = [
  ...new Set(features.map((feature) => feature.section)),
].map((title) => ({ title, features: features.filter((feature) => feature.section === title) }));

/** Undefined for a job type this version of the app does not know yet, such as one from a newer server. */
export function aiFeature(type: AiJobType): AiFeature | undefined {
  return AI_FEATURES[type];
}

export function aiJobTitle(type: AiJobType): string {
  return aiFeature(type)?.title ?? 'AI job';
}
