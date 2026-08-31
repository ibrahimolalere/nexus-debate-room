import path from 'path';
import os from 'os';

/**
 * Auf Vercel/Serverless ist process.cwd() read-only.
 * Cache landet dann in /tmp (ephemeral, pro Instance).
 */
export function getNexusCacheDir(): string {
    const onServerless =
        process.env.VERCEL === '1' ||
        Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
        process.env.NEXUS_CACHE_TMP === '1';
    if (onServerless) {
        return path.join(os.tmpdir(), 'nexus-cache');
    }
    return path.join(process.cwd(), 'data', 'nexus-cache');
}
