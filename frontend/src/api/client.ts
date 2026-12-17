import type { TokenResponse } from "../types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");

// Access token stays in memory only (never localStorage) to prevent XSS token theft
let accessToken: string | null = null;
let inFlightRefresh: Promise<TokenResponse | null> | null = null;
let authExpiredListener: ((reason?: string) => void) | null = null;

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAuthExpiredListener(listener: ((reason?: string) => void) | null): void {
  authExpiredListener = listener;
}

function extractErrorDetail(payload: unknown, fallbackStatus: number): string {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
  }
  return `Request failed with status ${fallbackStatus}`;
}

export async function refreshAccessSession(): Promise<TokenResponse | null> {
  // Share one in-flight refresh promise so concurrent 401s don't trigger reuse detection
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        accessToken = null;
        if (res.status === 403) {
          const data = await res.json().catch(() => null);
          authExpiredListener?.(extractErrorDetail(data, res.status));
        }
        return null;
      }
      const data = (await res.json()) as TokenResponse;
      accessToken = data.access_token;
      return data;
    } catch {
      accessToken = null;
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  retryOnUnauthorized?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { skipAuth = false, retryOnUnauthorized = true, headers, ...rest } = options;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  const mergedHeaders = new Headers(headers);
  if (rest.body && !(rest.body instanceof FormData) && !mergedHeaders.has("Content-Type")) {
    mergedHeaders.set("Content-Type", "application/json");
  }
  if (!skipAuth && accessToken) {
    mergedHeaders.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE}${normalizedPath}`, {
    ...rest,
    headers: mergedHeaders,
    credentials: "include",
  });

  if (response.status === 401 && !skipAuth && retryOnUnauthorized) {
    const refreshed = await refreshAccessSession();
    if (refreshed) {
      return apiRequest<T>(normalizedPath, {
        ...options,
        retryOnUnauthorized: false,
      });
    }
    authExpiredListener?.();
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const detail = extractErrorDetail(data, response.status);
    // If an active user's account was suspended/deactivated mid-session, end client session
    if (
      response.status === 403 &&
      (detail.toLowerCase().includes("account is inactive") ||
        detail.toLowerCase().includes("account is suspended"))
    ) {
      accessToken = null;
      authExpiredListener?.(detail);
    }
    throw new ApiError(response.status, detail);
  }

  return data as T;
}
