import fs from 'fs';
import path from 'path';
import { AppConfig } from '../types';

function deepMerge<T>(target: T, source: Partial<T>): T {
  const result = { ...target };
  for (const key of Object.keys(source as object) as (keyof T)[]) {
    const sv = source[key];
    const tv = result[key];
    if (
      sv !== undefined &&
      sv !== null &&
      typeof sv === 'object' &&
      !Array.isArray(sv) &&
      typeof tv === 'object' &&
      tv !== null &&
      !Array.isArray(tv)
    ) {
      (result as Record<string, unknown>)[key as string] = deepMerge(
        tv as object,
        sv as object
      );
    } else if (sv !== undefined) {
      result[key] = sv as T[keyof T];
    }
  }
  return result;
}

export function loadConfig(configPath?: string): AppConfig {
  const defaultPath = path.resolve(__dirname, '../../config/default.json');
  let config: AppConfig = JSON.parse(fs.readFileSync(defaultPath, 'utf-8'));

  const envPath = configPath || process.env.CODEJURY_CONFIG;
  if (envPath && fs.existsSync(envPath)) {
    const override = JSON.parse(fs.readFileSync(envPath, 'utf-8'));
    config = deepMerge(config, override);
  }

  config.github.token = process.env.GITHUB_TOKEN || config.github.token;
  config.service.port = parseInt(process.env.PORT || '', 10) || config.service.port;

  return config;
}
