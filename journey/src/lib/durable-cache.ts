/**
 * Durable Cache für Vercel:
 * 1) Memory (warm instance)
 * 2) /tmp (gleiche Instance)
 * 3) Optional Upstash Redis REST (über Instances hinweg)
 *
 * Env: UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 */
import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';

type CacheEntry<T> = { cachedAt: number; data: T };

const memory = new Map<string, CacheEntry<unknown>>();

function tmpDir(): string {
    return path.join(os.tmpdir(), 'nexus-cache');
}

function hasUpstash(): boolean {
    return Boolean(
        (process.env.UPSTASH_REDIS_REST_URL || '').trim() &&
            (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()
    );
}

async function upstashGet<T>(key: string): Promise<CacheEntry<T> | null> {
    if (!hasUpstash()) return null;
    const url = process.env.UPSTASH_REDIS_REST_URL!.replace(/\/$/, '');
    const token = process.env.UPSTASH_REDIS_REST_TOKEN!;
    try {
        const res = await fetch(`${url}/get/${encodeURIComponent(`nexus:${key}`)}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(4_000),
            cache: 'no-store',
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { result?: string | null };
        if (!json.result) return null;
        return JSON.parse(json.result) as CacheEntry<T>;
    } catch {
        return null;
    }
}

async function upstashSet<T>(key: string, entry: CacheEntry<T>, ttlSec: number): Promise<void> {
    if (!hasUpstash()) return;
    const url = process.env.UPSTASH_REDIS_REST_URL!.replace(/\/$/, '');
    const token = process.env.UPSTASH_REDIS_REST_TOKEN!;
    try {
        await fetch(`${url}/set/${encodeURIComponent(`nexus:${key}`)}/${encodeURIComponent(JSON.stringify(entry))}?EX=${ttlSec}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(4_000),
            cache: 'no-store',
        });
    } catch (err) {
        console.warn('[durable-cache] upstash set failed:', err);
    }
}

async function tmpGet<T>(key: string): Promise<CacheEntry<T> | null> {
    try {
        const raw = await fs.readFile(path.join(tmpDir(), `${key}.json`), 'utf-8');
        return JSON.parse(raw) as CacheEntry<T>;
    } catch {
        return null;
    }
}

async function tmpSet<T>(key: string, entry: CacheEntry<T>): Promise<void> {
    try {
        await fs.mkdir(tmpDir(), { recursive: true });
        await fs.writeFile(path.join(tmpDir(), `${key}.json`), JSON.stringify(entry));
    } catch (err) {
        console.warn('[durable-cache] tmp set failed:', err);
    }
}

export async function durableRead<T>(key: string, ttlMs: number): Promise<T | null> {
    const mem = memory.get(key) as CacheEntry<T> | undefined;
    if (mem && Date.now() - mem.cachedAt <= ttlMs) return mem.data;

    const remote = (await upstashGet<T>(key)) || (await tmpGet<T>(key));
    if (remote && Date.now() - remote.cachedAt <= ttlMs) {
        memory.set(key, remote);
        return remote.data;
    }
    return null;
}

export async function durableWrite<T>(key: string, data: T, ttlMs: number): Promise<void> {
    const entry: CacheEntry<T> = { cachedAt: Date.now(), data };
    memory.set(key, entry);
    await Promise.all([
        tmpSet(key, entry),
        upstashSet(key, entry, Math.max(60, Math.ceil(ttlMs / 1000))),
    ]);
}

export async function durableDelete(key: string): Promise<void> {
    memory.delete(key);
    try {
        await fs.unlink(path.join(tmpDir(), `${key}.json`));
    } catch {
        // ignore
    }
    if (!hasUpstash()) return;
    const url = process.env.UPSTASH_REDIS_REST_URL!.replace(/\/$/, '');
    const token = process.env.UPSTASH_REDIS_REST_TOKEN!;
    try {
        await fetch(`${url}/del/${encodeURIComponent(`nexus:${key}`)}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(4_000),
            cache: 'no-store',
        });
    } catch (err) {
        console.warn('[durable-cache] upstash del failed:', err);
    }
}

export function durableCacheBackend(): string {
    if (hasUpstash()) return 'upstash+memory+tmp';
    return 'memory+tmp';
}
