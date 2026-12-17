import { apiRequest } from "./client";
import type { MessageResponse, UserMe } from "../types";

export function fetchProfile(): Promise<UserMe> {
  return apiRequest<UserMe>("/profile");
}

export function updateProfile(full_name: string): Promise<UserMe> {
  return apiRequest<UserMe>("/profile", {
    method: "PATCH",
    body: JSON.stringify({ full_name }),
  });
}

export function changePassword(payload: {
  current_password: string;
  new_password: string;
  confirm_password: string;
}): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
