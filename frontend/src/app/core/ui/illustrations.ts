import { Disease } from '../config';

/** The folded-paper illustration set (public/illustrations). */
export const ILLUSTRATIONS = {
  heart: 'Heart',
  pancreas: 'Pancreas',
  kidneys: 'Kidneys',
  liver: 'Liver',
  skin: 'Skin cross-section',
  clipboard: 'Clinical clipboard',
  'dataset-stack': 'Dataset stack',
  'specimen-tube': 'Specimen tube',
  microscope: 'Microscope',
  lock: 'Privacy lock',
  'pulse-strip': 'Pulse strip',
  scales: 'Comparison scales',
  filter: 'Data filter',
} as const;

export type IllustrationName = keyof typeof ILLUSTRATIONS;

export const DISEASE_ILLUSTRATION: Record<Disease, IllustrationName> = {
  heart: 'heart',
  diabetes: 'pancreas',
  kidney: 'kidneys',
  liver: 'liver',
  skin: 'skin',
};

export const DISEASE_LABEL: Record<Disease, string> = {
  heart: 'Heart',
  diabetes: 'Diabetes',
  kidney: 'Kidney',
  liver: 'Liver',
  skin: 'Skin',
};

export function illustrationSrc(name: IllustrationName): string {
  return `illustrations/${name}.webp`;
}
