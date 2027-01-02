export type TrustPart = 'identity' | 'device' | 'behavior' | 'network';
export type TrustScores = Record<TrustPart, number>;

export interface TrustInput {
  mfaMethod: string;
  role: string;
  createdAt: string;
  deviceStatus: string;
  edrActive: boolean;
  diskEncrypted: boolean;
  osPatch: string;
  geoVelocity: number;
  loginHour: number;
  ipReputation: string;
  networkSegment: string;
}

export const WEIGHTS: Record<TrustPart, number>;
export const HIGH_RISK: number;
export function trustScore(session: TrustInput, now?: number): TrustScores & { total: number };
