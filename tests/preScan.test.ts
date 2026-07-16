import { runPreScan } from '../src/scanner/preScan';

describe('PreScan', () => {
  it('detects plaintext password storage', () => {
    const files = new Map([
      ['src/secrets.ts', 'val password = "hunter2"\nval token = "abc123"'],
    ]);
    const report = runPreScan(files);

    expect(report.prioritizedFiles).toHaveLength(1);
    expect(report.prioritizedFiles[0].file).toBe('src/secrets.ts');
    expect(report.prioritizedFiles[0].score).toBeGreaterThan(0);
  });

  it('detects DataStore putString without hashing', () => {
    const files = new Map([
      ['SettingsRepo.kt', 'prefs.putString("pin", enteredPin)'],
    ]);
    const report = runPreScan(files);

    const match = report.prioritizedFiles[0]?.matches.find(
      (m) => m.pattern.name === 'datastore-pref-put'
    );
    expect(match).toBeDefined();
    expect(report.autoFindings).toHaveLength(1); // critical → autoFinding
  });

  it('detects URL logged without redaction', () => {
    const files = new Map([
      ['Player.kt', 'Log.w(TAG, "failed to load: $url")'],
    ]);
    const report = runPreScan(files);

    const match = report.prioritizedFiles[0]?.matches.find(
      (m) => m.pattern.name === 'log-url-unredacted-android'
    );
    expect(match).toBeDefined();
  });

  it('detects weak cipher', () => {
    const files = new Map([
      ['Crypto.kt', 'val cipher = Cipher.getInstance("DES")'],
    ]);
    const report = runPreScan(files);

    expect(report.autoFindings).toHaveLength(1);
    expect(report.autoFindings[0].severity).toBe('critical');
    expect(report.autoFindings[0].issue).toContain('Weak');
  });

  it('detects hardcoded key', () => {
    const files = new Map([
      ['bad.kt', 'val encryptionKey = "mySecretKey123!"'],
    ]);
    const report = runPreScan(files);

    const autoFinding = report.autoFindings.find(
      (f) => f.issue.includes('Hardcoded')
    );
    expect(autoFinding).toBeDefined();
  });

  it('detects multiple patterns in one file', () => {
    const files = new Map([
      ['bad.kt', `
val password = "123"
val token = "abc"
Log.e(TAG, "auth failed url=$url token=$token")
Cipher.getInstance("DES")
      `.trim()],
    ]);
    const report = runPreScan(files);

    expect(report.prioritizedFiles[0].matches.length).toBeGreaterThanOrEqual(3);
  });

  it('does not flag safe files', () => {
    const files = new Map([
      ['SafeCode.kt', 'fun add(a: Int, b: Int) = a + b'],
    ]);
    const report = runPreScan(files);

    expect(report.prioritizedFiles).toHaveLength(0);
    expect(report.autoFindings).toHaveLength(0);
  });

  it('produces a summary', () => {
    const files = new Map([
      ['A.kt', 'val password = "x"'],
    ]);
    const report = runPreScan(files);

    expect(report.summary).toContain('Pre-scan complete');
    expect(report.summary).toContain('1 file(s) scanned');
  });

  it('detects C# weak crypto and SQL injection', () => {
    const files = new Map([['AuthService.cs', `
      var cmd = new SqlCommand("SELECT * FROM Users WHERE name = '" + userName + "'");
      var provider = new DESCryptoServiceProvider();
      Console.WriteLine("token is " + accessToken);
    `]]);
    const report = runPreScan(files);

    const names = report.prioritizedFiles[0]?.matches.map(m => m.pattern.name) || [];
    expect(names).toContain('csharp-sql-injection');
    expect(names).toContain('csharp-weak-crypto');
    expect(names).toContain('csharp-debug-logging');
    // 3 critical patterns → 3 autoFindings
    const criticalAuto = report.autoFindings.filter(f => f.severity === 'critical');
    expect(criticalAuto.length).toBeGreaterThanOrEqual(2);
  });
});
