import { apiRequest } from "./client";
import type { MessageResponse, RegisterResponse, TokenResponse, UserMe } from "../types";

export function registerUser(payload: {
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
}): Promise<RegisterResponse> {
  return apiRequest<RegisterResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

export function loginUser(payload: { email: string; password: string }): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

export function logoutUser(): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/logout", {
    method: "POST",
    skipAuth: true,
  });
}

export function fetchCurrentUser(): Promise<UserMe> {
  return apiRequest<UserMe>("/auth/me");
}

export function requestPasswordReset(email: string): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
    skipAuth: true,
  });
}

export interface ResetTokenValidation {
  valid: boolean;
  message: string;
  expires_at: string;
  remaining_seconds: number;
}

export function validatePasswordResetToken(token: string): Promise<ResetTokenValidation> {
  const qs = new URLSearchParams({ token });
  return apiRequest<ResetTokenValidation>(
    `/auth/reset-password/validate?${qs.toString()}`,
    { skipAuth: true }
  );
}

export function confirmPasswordReset(payload: {
  token: string;
  new_password: string;
  confirm_password: string;
}): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}
