export interface QualityProfile {
  readonly name: string;
  readonly maxPixelRatio: number;
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  readonly antialias: boolean;
}

export const MAXIMUM_QUALITY: QualityProfile = {
  name: 'Maximum',
  maxPixelRatio: 2,
  shadows: true,
  shadowMapSize: 4096,
  antialias: true,
};

export function getEffectivePixelRatio(profile: QualityProfile): number {
  return Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
}
