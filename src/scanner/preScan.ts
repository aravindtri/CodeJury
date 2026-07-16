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
  // ═══ Credential storage — all languages ═══
  {
    name: 'plaintext-password-storage',
    regex: /\b(password|passwd|pwd|secret|apiKey|api_key|API_KEY|PRIVATE_KEY)\b/gi,
    severity: 'high', agent: 'security', issue: 'Potential plaintext credential storage', weight: 8,
  },
  {
    name: 'plaintext-pin-storage',
    regex: /\bpin\b/gi,
    severity: 'high', agent: 'security', issue: 'PIN value may be stored as plaintext', weight: 7,
  },
  // Kotlin/Android
  {
    name: 'datastore-pref-put',
    regex: /\.putString\s*\(|preferences\[\s*['"]\w*pass|\.saveString\s*\(/gi,
    severity: 'critical', agent: 'security', issue: 'Value written to DataStore/SharedPreferences — verify hashing', weight: 10,
  },
  // C/C++ credential patterns
  {
    name: 'getenv-credential',
    regex: /\bgetenv\s*\(\s*"[^"]*(?:PASS|SECRET|TOKEN|KEY)[^"]*"/gi,
    severity: 'medium', agent: 'security', issue: 'Environment variable read for credential — verify no plaintext logging', weight: 6,
  },
  // Python credential patterns
  {
    name: 'os-environ-credential',
    regex: /\bos\.environ\[?['"][^'"]*(?:PASS|SECRET|TOKEN|KEY)[^'"]*['"]\]?/gi,
    severity: 'medium', agent: 'security', issue: 'os.environ access for credential — verify no logging', weight: 6,
  },
  {
    name: 'django-settings-secret',
    regex: /SECRET_KEY\s*=|DEBUG\s*=\s*True/gi,
    severity: 'high', agent: 'security', issue: 'Django SECRET_KEY exposed or DEBUG=True in production config', weight: 9,
  },
  // Ruby/Rails credential patterns
  {
    name: 'rails-credentials-plaintext',
    regex: /Rails\.application\.credentials|Rails\.application\.secrets|ENV\[['"]\w*KEY/gi,
    severity: 'medium', agent: 'security', issue: 'Rails credential access — verify encrypted credentials are used', weight: 6,
  },
  // Go credential patterns
  {
    name: 'go-hardcoded-key',
    regex: /(?:var|const)\s+\w*(?:key|secret|token|password)\w*\s*=\s*"[^"]{4,}"/gi,
    severity: 'critical', agent: 'security', issue: 'Hardcoded key/secret/token in Go — use environment variables', weight: 10,
  },
  // Generic
  {
    name: 'room-credential-entity',
    regex: /@(Entity|ColumnInfo).*password|@(Entity|ColumnInfo).*token|@(Entity|ColumnInfo).*secret/gi,
    severity: 'critical', agent: 'security', issue: 'Credential stored in Room DB — verify encryption', weight: 10,
  },

  // ═══ Logging leaks — multi-language ═══
  {
    name: 'log-url-unredacted-android',
    regex: /Log\.[weid]\s*\(\s*\w+\s*,\s*[^)]*\burl\b[^)]*\)/gi,
    severity: 'high', agent: 'security', issue: 'Android Log with URL — may leak credentials', weight: 9,
  },
  {
    name: 'log-url-unredacted-generic',
    regex: /(?:log|logger|LOG|Logger)(?:\.\w+)?\s*\([^)]*\burl\b[^)]*\)/gi,
    severity: 'high', agent: 'security', issue: 'Logger call with URL — may leak credentials in query/path', weight: 8,
  },
  {
    name: 'log-credential-leak',
    regex: /(?:log|logger|LOG|Logger|console|print|println|fmt\.Print|eprintln|error_log)\s*\([^)]*\b(password|token|secret|passphrase|pin|private_key)\b/gi,
    severity: 'critical', agent: 'security', issue: 'Log/print statement references credential variable', weight: 10,
  },
  {
    name: 'log-unredacted-request',
    regex: /(?:log|logger|LOG)\s*\([^)]*\b(request|response)\b(?!.*redact)/gi,
    severity: 'medium', agent: 'security', issue: 'Request/response logged without visible redaction', weight: 6,
  },
  // C/C++ specific
  {
    name: 'printf-format-string',
    regex: /\bprintf\s*\(\s*\w+\s*\)(?!\s*,\s*)/gi,
    severity: 'high', agent: 'security', issue: 'printf with variable format string — format string vulnerability', weight: 9,
  },

  // ═══ Crypto misuse — multi-language ═══
  {
    name: 'weak-cipher-java',
    regex: /\bCipher\.getInstance\s*\(\s*"(DES|RC4|Blowfish|AES\/ECB|RSA\/ECB)/i,
    severity: 'critical', agent: 'security', issue: 'Weak/deprecated Java cipher algorithm', weight: 10,
  },
  {
    name: 'weak-hash-python',
    regex: /\bhashlib\.(?:md5|sha1)\s*\(/gi,
    severity: 'high', agent: 'security', issue: 'Weak hash (md5/sha1) — use sha256 or bcrypt for passwords', weight: 9,
  },
  {
    name: 'weak-hash-generic',
    regex: /\b(?:MD5|SHA-?1)\b(?!.*(?:not|don'?'t|avoid))/gi,
    severity: 'high', agent: 'security', issue: 'Weak hash algorithm referenced — use SHA-256+ or bcrypt/PBKDF2/Argon2', weight: 9,
  },
  {
    name: 'hardcoded-key-any',
    regex: /\b(?:const|static|val|var|let|final)\s+\w*(?:key|iv|salt|nonce|secret)\w*\s*[:=]\s*"(?!\s*")([^"]{4,})/gi,
    severity: 'critical', agent: 'security', issue: 'Hardcoded cryptographic key, IV, or salt', weight: 10,
  },
  {
    name: 'base64-suspicious',
    regex: /Base64\.(?:encode|decode)\s*\(|base64\.(?:b64encode|b64decode|encodebytes|decodebytes)\s*\(|btoa\s*\(|atob\s*\(/gi,
    severity: 'low', agent: 'security', issue: 'Base64 used — verify it follows encryption, not encoding-as-security', weight: 4,
  },
  {
    name: 'rand-insecure',
    regex: /\b(?:rand\s*\(|Math\.random\s*\(|random\.randint\s*\()/gi,
    severity: 'medium', agent: 'security', issue: 'Insecure random — use SecureRandom / secrets module / crypto.rand', weight: 7,
  },

  // ═══ Injection / execution — multi-language ═══
  {
    name: 'runtime-exec',
    regex: /\b(?:Runtime\.getRuntime\(\)\.exec\s*\(|ProcessBuilder\s*\(|system\s*\(|exec\s*\(|subprocess\.(?:call|run|Popen)\s*\(|os\.system\s*\(|os\.popen\s*\(|shell_exec\s*\(|exec\s*\(|`[^`]*\$)/gi,
    severity: 'critical', agent: 'security', issue: 'Shell/command execution — check for injection', weight: 10,
  },
  {
    name: 'sql-injection-risk',
    regex: /\b(?:execute\s*\(\s*["'`].*\$\{|executeQuery\s*\(\s*["'`].*\+|\bcursor\.execute\s*\(\s*f["'])/gi,
    severity: 'critical', agent: 'security', issue: 'Potential SQL injection — string concatenation in query', weight: 10,
  },
  {
    name: 'unsafe-deserialization',
    regex: /\b(?:pickle\.(?:loads|load)\s*\(|yaml\.load\s*\(|unserialize\s*\(|json\.parse\s*\(.*untrusted|eval\s*\(\s*\w)/gi,
    severity: 'high', agent: 'security', issue: 'Unsafe deserialization — verify input is trusted', weight: 9,
  },
  {
    name: 'xss-risk',
    regex: /\b(?:innerHTML\s*=|dangerouslySetInnerHTML|v-html|Document\s*\(\s*\)\.write|escapeHTML|mark_safe|safe\s*\(\s*)/gi,
    severity: 'high', agent: 'security', issue: 'Potential XSS vector — unescaped user input in HTML', weight: 8,
  },

  // ═══ Memory safety — C/C++ ═══
  {
    name: 'unsafe-memory-c',
    regex: /\b(?:strcpy\s*\(|strcat\s*\(|sprintf\s*\(|gets\s*\(|scanf\s*\(\s*"%s)/gi,
    severity: 'critical', agent: 'security', issue: 'Unsafe C function — use strncpy/strncat/snprintf/fgets instead', weight: 10,
  },
  {
    name: 'malloc-no-check',
    regex: /\bmalloc\s*\(\s*(?!.*NULL|.*nullptr)(?![\s\S]{0,30}?if\s*\()/gi,
    severity: 'high', agent: 'security', issue: 'malloc without visible NULL check — risk of null pointer dereference', weight: 8,
  },
  {
    name: 'unsafe-rust-block',
    regex: /\bunsafe\s*\{/gi,
    severity: 'medium', agent: 'security', issue: 'Unsafe Rust block — verify safety invariants are documented', weight: 7,
  },

  // ═══ C# / .NET specific ═══
  {
    name: 'csharp-weak-crypto',
    regex: /\b(?:DESCryptoServiceProvider|RC2CryptoServiceProvider|TripleDESCryptoServiceProvider|MD5CryptoServiceProvider|SHA1CryptoServiceProvider)\b/gi,
    severity: 'critical', agent: 'security', issue: 'Weak/deprecated .NET crypto provider — use Aes.Create/SHA256', weight: 10,
  },
  {
    name: 'csharp-plaintext-config',
    regex: /\bConfigurationManager\.AppSettings\[['"]\w*(?:password|secret|token|key)['"]]/gi,
    severity: 'high', agent: 'security', issue: 'Credential in app.config AppSettings — use User Secrets / Azure Key Vault / DPAPI', weight: 9,
  },
  {
    name: 'csharp-sql-injection',
    regex: /\bnew\s+SqlCommand\s*\(\s*["']\s*SELECT.*\+.*\b|\bcmd\.CommandText\s*\+=/gi,
    severity: 'critical', agent: 'security', issue: 'SQL injection via concatenation — use SqlParameter / Dapper / EF Core', weight: 10,
  },
  {
    name: 'csharp-process-injection',
    regex: /\bProcess\.Start\s*\(\s*[^)]*\w*(?:input|user|arg|url|path)\w*/gi,
    severity: 'high', agent: 'security', issue: 'Process.Start with untrusted input — validate/sanitize arguments', weight: 9,
  },
  {
    name: 'csharp-securestring-misuse',
    regex: /\bnew\s+NetworkCredential\s*\(\s*[^)]*\.ToString\(\)\s*\)/gi,
    severity: 'high', agent: 'security', issue: 'SecureString converted to String defeats the purpose — pass SecureString directly', weight: 8,
  },
  {
    name: 'csharp-path-traversal',
    regex: /\bPath\.Combine\s*\(\s*[^)]*\w*(?:input|user|filename|upload)/gi,
    severity: 'high', agent: 'security', issue: 'Path.Combine with user input — verify Path.GetFullPath + base-dir check', weight: 8,
  },
  {
    name: 'csharp-debug-logging',
    regex: /\bConsole\.WriteLine\s*\([^)]*\b(?:password|token|secret|key|credential)\b/gi,
    severity: 'critical', agent: 'security', issue: 'Console.WriteLine with credential — use ILogger with redaction', weight: 10,
  },
  {
    name: 'csharp-xml-external-entity',
    regex: /\bnew\s+XmlDocument\s*\(\s*\)\s*\.Load\s*\(|XmlReader\.Create\s*\([^)]*(?!.*DtdProcessing\.Prohibit)/gi,
    severity: 'high', agent: 'security', issue: 'XML parser without DTD prohibition — XXE vulnerability', weight: 9,
  },
  {
    name: 'csharp-httpclient-leak',
    regex: /\bnew\s+HttpClient\s*\(\s*\)/gi,
    severity: 'medium', agent: 'performance', issue: 'HttpClient instantiated per-request — use IHttpClientFactory for socket exhaustion prevention', weight: 7,
  },
  {
    name: 'csharp-async-void',
    regex: /\basync\s+void\s+\w+\s*\(/gi,
    severity: 'medium', agent: 'performance', issue: 'async void method — exceptions cannot be caught, use async Task instead', weight: 6,
  },

  // ═══ Performance ═══
  {
    name: 'blocking-main-thread',
    regex: /(?:Thread\.sleep|\.readBytes|\.readText|time\.sleep|\.join\s*\(\s*\d)/gi,
    severity: 'medium', agent: 'performance', issue: 'Potential blocking operation — consider async alternative', weight: 5,
  },
  {
    name: 'missing-cancel-check',
    regex: /while\s*\(true\)\s*(?![\s\S]{0,80}?(?:ensureActive|isActive|yield|cancelled|ctx\.Done))/gi,
    severity: 'medium', agent: 'performance', issue: 'Loop without cancellation/timeout check', weight: 5,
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
