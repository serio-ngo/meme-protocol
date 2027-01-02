export function remember(key: string, value: string | null) {
    try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

export function stored(key: string) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

export function recall<T extends string>(key: string, allowed: readonly T[]): T | undefined {
    const value = stored(key) as T;
    return allowed.includes(value) ? value : undefined;
}

export function restore<T extends object>(key: string, fallback: T): T {
    try {
        return { ...fallback, ...(JSON.parse(stored(key) ?? "{}") as Partial<T>) };
    } catch {
        return fallback;
    }
}
