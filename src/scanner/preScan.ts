import { Finding, AgentName } from '../types';

export interface ScanPattern {
  name: string;
  regex: RegExp;
  severity: 'critical' | 'high' | 'medium' | 'low';
  agent: AgentName;
  issue: string;
  weight: number;
}

export interface ScanResult {
  file: string;
  score: number;
  matches: { pattern: ScanPattern; line: number; snippet: string }[];
}

export interface PreScanReport {
  prioritizedFiles: ScanResult[];
  autoFindings: Finding[];
  summary: string;
}

const PATTERNS: ScanPattern[] = [
  // ── Credential storage ──
  {
    name: 'plaintext-password-storage',
    regex: /\b(password|passwd|pwd|secret|apiKey|api_key)\b/gi,
    severity: 'high', agent: 'security', issue: 'Potential plaintext credential storage', weight: 8,
  },
  {
    name: 'plaintext-pin-storage',
    regex: /\bpin\b/gi,
    severity: 'high', agent: 'security', issue: 'PIN value may be stored as plaintext', weight: 7,
  },
  {
    name: 'datastore-pref-put',
    regex: /\.putString\s*\(|preferences\[\s*['"]\w*pass|\.saveString\s*\(/gi,
    severity: 'critical', agent: 'security', issue: 'Value written to DataStore/SharedPreferences — verify hashing', weight: 10,
  },
  {
    name: 'room-credential-entity',
    regex: /@(Entity|ColumnInfo).*password|@(Entity|ColumnInfo).*token|@(Entity|ColumnInfo).*secret/gi,
    severity: 'critical', agent: 'security', issue: 'Credential stored in Room DB — verify encryption', weight: 10,
  },

  // ── Logging leaks ──
  {
    name: 'log-url-unredacted',
    regex: /Log\.[weid]\s*\(\s*\w+\s*,\s*[^)]*\burl\b[^)]*\)/gi,
    severity: 'high', agent: 'security', issue: 'URL logged without redaction — may leak query credentials', weight: 9,
  },
  {
    name: 'log-credential-leak',
    regex: /Log\.[weid]\s*\([^)]*\b(password|token|secret|passphrase|pin)\b/gi,
    severity: 'critical', agent: 'security', issue: 'Log statement references credential variable', weight: 10,
  },
  {
    name: 'log-unredacted-request',
    regex: /Log\.[weid]\s*\([^)]*\b(request|response)\b(?!.*redact)/gi,
    severity: 'medium', agent: 'security', issue: 'Request/response logged without visible redaction', weight: 6,
  },

  // ── Crypto misuse ──
  {
    name: 'weak-cipher',
    regex: /\bCipher\.getInstance\s*\(\s*"(DES|RC4|Blowfish|AES\/ECB|RSA\/ECB)/i,
    severity: 'critical', agent: 'security', issue: 'Weak/deprecated cipher algorithm in use', weight: 10,
  },
  {
    name: 'hardcoded-key',
    regex: /\b(private\s+)?(val|var)\s+\w*(?:key|iv|salt|nonce)\w*\s*=\s*"(?!\s*")([^"]{4,})/gi,
    severity: 'critical', agent: 'security', issue: 'Hardcoded cryptographic key, IV, or salt', weight: 10,
  },
  {
    name: 'weak-hash',
    regex: /\bMessageDigest\.getInstance\s*\(\s*"(MD5|SHA-?1)\s*"\s*\)/gi,
    severity: 'high', agent: 'security', issue: 'Weak hash for password/PIN — use bcrypt/PBKDF2/Argon2', weight: 9,
  },
  {
    name: 'base64-suspicious',
    regex: /Base64\.(encode|decode)\s*\(/gi,
    severity: 'low', agent: 'security', issue: 'Base64 used — verify it follows encryption, not encoding-as-security', weight: 4,
  },

  // ── Input/URL safety ──
  {
    name: 'unvalidated-url',
    regex: /\bnew\s+URL\s*\(|\.openConnection\s*\(|\.parse\s*\([^)]*url/gi,
    severity: 'medium', agent: 'security', issue: 'URL from input — verify validation', weight: 5,
  },
  {
    name: 'runtime-exec',
    regex: /\bRuntime\.getRuntime\(\)\.exec\s*\(|ProcessBuilder\s*\(/gi,
    severity: 'critical', agent: 'security', issue: 'Shell execution — check for command injection', weight: 10,
  },

  // ── Performance ──
  {
    name: 'blocking-main-thread',
    regex: /(?:Thread\.sleep|\.readBytes|\.readText)\s*\(/gi,
    severity: 'medium', agent: 'performance', issue: 'Potential blocking I/O on main thread', weight: 5,
  },
  {
    name: 'missing-cancel-check',
    regex: /while\s*\(true\)\s*(?![\s\S]{0,80}?(?:ensureActive|isActive|yield))/gi,
    severity: 'medium', agent: 'performance', issue: 'Loop without cancellation check — may block shutdown', weight: 5,
  },
];

/** Run all patterns against a map of filename→content and return prioritized results. */
export function runPreScan(files: Map<string, string>): PreScanReport {
  const results: ScanResult[] = [];
  const autoFindings: Finding[] = [];

  for (const [filename, content] of files) {
    const lines = content.split('\n');
    const matches: ScanResult['matches'] = [];

    for (const pattern of PATTERNS) {
      // Skip the file-size pattern — handled separately
      if (pattern.name === 'oversized-file') continue;

      const rolled = pattern.regex;
      rolled.lastIndex = 0;

      // Scan line by line for accurate line numbers
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        rolled.lastIndex = 0;
        if (rolled.test(line)) {
          const snippet = line.trim().substring(0, 120);
          matches.push({ pattern, line: i + 1, snippet });

          // Auto-findings for unmistakable critical patterns
          if (pattern.severity === 'critical') {
            autoFindings.push({
              file: filename,
              line: i + 1,
              severity: pattern.severity,
              issue: pattern.issue,
              suggestion: `[Pre-scan auto-detected: ${pattern.name}] Review this location for the flagged risk`,
              agent: pattern.agent,
            });
          }
        }
      }
    }

    // File size check
    if (lines.length > 500) {
      matches.push({
        pattern: {
          name: 'oversized-file', regex: /^/, severity: 'low',
          agent: 'style', issue: 'File exceeds 500 lines — consider splitting', weight: 2,
        },
        line: 1,
        snippet: `${lines.length} lines total`,
      });
    }

    if (matches.length > 0) {
      const score = matches.reduce((sum, m) => sum + m.pattern.weight, 0);
      results.push({ file: filename, score, matches });
    }
  }

  // Sort by score descending
  results.sort((a, b) => b.score - a.score);

  const critical = autoFindings.filter(f => f.severity === 'critical').length;
  const high = autoFindings.filter(f => f.severity === 'high').length;
  const scanned = files.size;
  const flagged = results.length;

  return {
    prioritizedFiles: results,
    autoFindings,
    summary: `Pre-scan complete: ${scanned} file(s) scanned, ${flagged} flagged. ${autoFindings.length} auto-finding(s) (${critical} critical, ${high} high). Top files: ${results.slice(0, 3).map(r => r.file).join(', ')}`,
  };
}
