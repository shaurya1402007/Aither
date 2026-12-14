import type { SafetyNotice } from '../../src/types/aether.ts';

export interface ConsequentialCheck {
  requiresConfirmation: boolean;
  categories: string[];
  notice: SafetyNotice | null;
}

const CONSEQUENTIAL_PATTERNS: Array<{ category: string; regex: RegExp }> = [
  {
    category: 'External communication',
    regex: /\b(send\s+(an?\s+)?(email|message|slack|sms|text|dm)|email\s+to|post\s+publicly|publish\s+to)\b/i,
  },
  {
    category: 'Financial transaction',
    regex: /\b(purchase|buy\s+now|checkout|place\s+order|wire\s+transfer|pay\s+\$|charge\s+card|subscribe\s+and\s+pay)\b/i,
  },
  {
    category: 'Destructive data deletion',
    regex: /\b(delete\s+all|wipe\s+(database|memory|account|files)|drop\s+table|purge\s+records|rm\s+-rf)\b/i,
  },
  {
    category: 'Account or credential change',
    regex: /\b(change\s+password|rotate\s+keys|update\s+billing|grant\s+admin|revoke\s+access|modify\s+account\s+settings)\b/i,
  },
  {
    category: 'External system execution',
    regex: /\b(run\s+shell|execute\s+command|deploy\s+to\s+prod|push\s+to\s+main|automate\s+browser|click\s+submit)\b/i,
  },
];

const SENSITIVE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'API key or bearer token', regex: /\b(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{20,}|Bearer\s+[A-Za-z0-9\-._~+/]+=*)\b/ },
  { label: 'Private key block', regex: /-----BEGIN\s+(RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/ },
  { label: 'Payment card pattern', regex: /\b(?:\d[ -]*?){13,16}\b/ },
  { label: 'Government ID / SSN pattern', regex: /\b\d{3}-\d{2}-\d{4}\b/ },
  { label: 'Explicit password literal', regex: /\b(password|passcode|secret_key|pin)\s*[:=]\s*\S{4,}/i },
];

export function classifyConsequentialIntent(input: string): ConsequentialCheck {
  const categories: string[] = [];
  for (const rule of CONSEQUENTIAL_PATTERNS) {
    if (rule.regex.test(input)) {
      categories.push(rule.category);
    }
  }

  if (categories.length === 0) {
    return { requiresConfirmation: false, categories: [], notice: null };
  }

  return {
    requiresConfirmation: true,
    categories,
    notice: {
      level: 'approval_required',
      title: 'Consequential action boundary detected',
      detail:
        'AETHER will not execute external communications, purchases, deletions, or system mutations automatically. Review any drafted plan or artifact and confirm explicitly before taking action.',
      categories,
    },
  };
}

export function detectSensitiveContent(input: string): {
  hasSensitiveData: boolean;
  matchedLabels: string[];
} {
  const matchedLabels: string[] = [];
  for (const pattern of SENSITIVE_PATTERNS) {
    if (pattern.regex.test(input)) {
      matchedLabels.push(pattern.label);
    }
  }
  return {
    hasSensitiveData: matchedLabels.length > 0,
    matchedLabels,
  };
}

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
];

export function validateExternalUrl(rawUrl: string): { valid: boolean; normalizedUrl: string; domain: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, normalizedUrl: '', domain: '' };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || PRIVATE_IP_PATTERNS.some((re) => re.test(hostname))) {
      return { valid: false, normalizedUrl: '', domain: '' };
    }
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      domain: hostname.replace(/^www\./, ''),
    };
  } catch {
    return { valid: false, normalizedUrl: '', domain: '' };
  }
}

export function clampText(input: string, maxLength: number): string {
  const normalized = input.replace(/\0/g, '').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return normalized.slice(0, maxLength);
}
