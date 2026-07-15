/**
 * Detects programming language from filename and content heuristics.
 * Used by agents to adapt their analysis style and by the pre-scanner
 * to select language-appropriate grep patterns.
 */

export type Language =
  | 'typescript' | 'javascript' | 'kotlin' | 'java'
  | 'c' | 'cpp' | 'python' | 'go' | 'rust'
  | 'ruby' | 'php' | 'swift' | 'csharp'
  | 'shell' | 'sql' | 'unknown';

export interface LanguageContext {
  language: Language;
  /** File extensions in this change */
  extensions: string[];
  /** Common patterns for this language (threading, error handling, etc.) */
  features: {
    asyncModel: 'promises' | 'coroutines' | 'threads' | 'async-await' | 'callbacks' | 'green-threads' | 'goroutines' | 'none';
    packageManager: string | null;
    testFramework: string | null;
    docFormat: 'jsdoc' | 'docstring' | 'doxygen' | 'rdoc' | 'godoc' | 'none';
    loggingPattern: string[];
    credentialStorage: string[];
  };
}

const EXTENSION_MAP: Record<string, Language> = {
  ts: 'typescript', tsx: 'typescript',
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  kt: 'kotlin', kts: 'kotlin',
  java: 'java',
  c: 'c', h: 'c',
  cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hxx: 'cpp',
  py: 'python', pyi: 'python',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  swift: 'swift',
  cs: 'csharp',
  sh: 'shell', bash: 'shell', zsh: 'shell',
  sql: 'sql',
};

const LANGUAGE_FEATURES: Record<Language, LanguageContext['features']> = {
  typescript: { asyncModel: 'promises', packageManager: 'npm', testFramework: 'jest', docFormat: 'jsdoc', loggingPattern: ['console.log', 'console.error', 'Log\\.'], credentialStorage: ['.env', 'process.env', 'config.json'] },
  javascript: { asyncModel: 'promises', packageManager: 'npm', testFramework: 'jest', docFormat: 'jsdoc', loggingPattern: ['console.log', 'console.error'], credentialStorage: ['.env', 'process.env'] },
  kotlin: { asyncModel: 'coroutines', packageManager: 'gradle', testFramework: 'junit', docFormat: 'doxygen', loggingPattern: ['Log\\.[weid]'], credentialStorage: ['SharedPreferences', 'DataStore', 'putString'] },
  java: { asyncModel: 'threads', packageManager: 'maven', testFramework: 'junit', docFormat: 'doxygen', loggingPattern: ['Log\\.[weid]', 'logger\\.'], credentialStorage: ['SharedPreferences', 'Preferences'] },
  c: { asyncModel: 'threads', packageManager: null, testFramework: null, docFormat: 'doxygen', loggingPattern: ['printf', 'fprintf', 'syslog'], credentialStorage: ['getenv', '.env'] },
  cpp: { asyncModel: 'threads', packageManager: null, testFramework: 'gtest', docFormat: 'doxygen', loggingPattern: ['std::cout', 'std::cerr', 'LOG\\('], credentialStorage: ['getenv', '.env'] },
  python: { asyncModel: 'async-await', packageManager: 'pip', testFramework: 'pytest', docFormat: 'docstring', loggingPattern: ['logging\\.', 'print\\(', 'logger\\.'], credentialStorage: ['os.environ', '.env'] },
  go: { asyncModel: 'goroutines', packageManager: 'go modules', testFramework: 'testing', docFormat: 'godoc', loggingPattern: ['log\\.', 'fmt\\.'], credentialStorage: ['os.Getenv', '.env'] },
  rust: { asyncModel: 'async-await', packageManager: 'cargo', testFramework: 'cargo test', docFormat: 'doxygen', loggingPattern: ['println!', 'log::', 'eprintln!'], credentialStorage: ['std::env::var', '.env'] },
  ruby: { asyncModel: 'green-threads', packageManager: 'bundler', testFramework: 'rspec', docFormat: 'rdoc', loggingPattern: ['logger\\.', 'puts', 'Rails\\.logger'], credentialStorage: ['ENV[', 'Rails.application.credentials'] },
  php: { asyncModel: 'none', packageManager: 'composer', testFramework: 'phpunit', docFormat: 'doxygen', loggingPattern: ['error_log', '\\$logger->'], credentialStorage: ['\\$_ENV', 'getenv'] },
  swift: { asyncModel: 'async-await', packageManager: 'swiftpm', testFramework: 'xctest', docFormat: 'doxygen', loggingPattern: ['print\\(', 'os_log'], credentialStorage: ['ProcessInfo.processInfo.environment', 'Keychain'] },
  csharp: { asyncModel: 'async-await', packageManager: 'nuget', testFramework: 'nunit', docFormat: 'doxygen', loggingPattern: ['Console\\.', 'ILogger', 'Log\\.'], credentialStorage: ['Environment.GetEnvironmentVariable', 'appsettings.json'] },
  shell: { asyncModel: 'none', packageManager: null, testFramework: null, docFormat: 'none', loggingPattern: ['echo', 'printf'], credentialStorage: ['export ', '\\$\\{', 'source '] },
  sql: { asyncModel: 'none', packageManager: null, testFramework: null, docFormat: 'none', loggingPattern: [], credentialStorage: [] },
  unknown: { asyncModel: 'none', packageManager: null, testFramework: null, docFormat: 'none', loggingPattern: ['log', 'print', 'error'], credentialStorage: ['password', 'secret', 'token', 'key'] },
};

/** Detect language from a single filename. */
export function detectLanguage(filename: string): Language {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return EXTENSION_MAP[ext] || 'unknown';
}

/** Detect the primary language and features for a set of changed files. */
export function analyzeLanguageContext(filenames: string[]): LanguageContext {
  const langCounts = new Map<Language, number>();
  const extensions = new Set<string>();

  for (const f of filenames) {
    const ext = f.split('.').pop()?.toLowerCase() || '';
    if (ext) extensions.add(ext);
    const lang = EXTENSION_MAP[ext] || 'unknown';
    langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
  }

  // Pick the majority language
  let primary: Language = 'unknown';
  let maxCount = 0;
  for (const [lang, count] of langCounts) {
    if (count > maxCount) { primary = lang; maxCount = count; }
  }

  return {
    language: primary,
    extensions: [...extensions],
    features: LANGUAGE_FEATURES[primary],
  };
}

/** Generate a language-adaptation note for agent prompts. */
export function languageNote(ctx: LanguageContext): string {
  const f = ctx.features;
  return [
    `The code is written in **${ctx.language}** (files: ${ctx.extensions.map(e => '.' + e).join(', ')}). Adapt your analysis:`,
    `- Async/concurrency model: ${f.asyncModel}`,
    f.packageManager ? `- Package/dependency manager: ${f.packageManager}` : '',
    f.docFormat !== 'none' ? `- Documentation format: ${f.docFormat}` : '',
    `- Look for logging in: ${f.loggingPattern.join(', ') || 'standard output/error'}`,
    `- Credentials may be stored in: ${f.credentialStorage.join(', ') || 'environment variables or config files'}`,
    '',
    'Do NOT apply conventions from other languages. Review the code as it would be reviewed by an experienced ' +
    ctx.language + ' developer. Use the correct terminology, idioms, and best practices for this language.',
  ].filter(Boolean).join('\n');
}
