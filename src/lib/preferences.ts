export function remember(key: string, value: string | null) {
    try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

export function recall<T extends string>(key: string, allowed: readonly T[]): T | undefined {
    try {
        const value = localStorage.getItem(key) as T;
        return allowed.includes(value) ? value : undefined;
    } catch {
        return undefined;
    }
}

export function restore<T extends object>(key: string, fallback: T): T {
    try {
        const stored = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<T>;
        return { ...fallback, ...stored };
    } catch {
        return fallback;
    }
}
