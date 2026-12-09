// Single place for app-wide constants.

/** App name: change it here only. */
export const APP_NAME = 'Prism';

export const DECISION_SUPPORT_LABEL = 'Decision support, not a diagnosis.';

export type RiskLevel = 'low' | 'moderate' | 'high';

/** Risk thresholds on the estimated probability (0–1). Low < low, High > high. */
export const RISK_THRESHOLDS = { low: 0.2, high: 0.5 };

export function levelFor(probability: number): RiskLevel {
  if (probability < RISK_THRESHOLDS.low) return 'low';
  if (probability > RISK_THRESHOLDS.high) return 'high';
  return 'moderate';
}

export const RISK_LABELS: Record<RiskLevel, string> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
};

export const SESSION = {
  /** Sign out after this many minutes without activity. */
  idleMinutes: 30,
  /** Show the warning dialog this many seconds before sign-out. */
  warningSeconds: 60,
};

export const LOCKOUT = {
  maxFailedAttempts: 5,
  lockMinutes: 5,
};

export const PASSWORD_RULES = {
  minLength: 10,
};

export type Disease = 'heart' | 'diabetes' | 'kidney' | 'liver' | 'skin';
export const DISEASES: Disease[] = ['heart', 'diabetes', 'kidney', 'liver', 'skin'];
