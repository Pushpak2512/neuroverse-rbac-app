const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | null {
  const cleaned = email.trim();
  if (!cleaned) return "Email is required.";
  if (!EMAIL_REGEX.test(cleaned)) return "Please enter a valid email address.";
  return null;
}

export function validateFullName(name: string): string | null {
  const cleaned = name.trim();
  if (cleaned.length < 2) return "Full name must be at least 2 characters.";
  if (cleaned.length > 120) return "Full name must be at most 120 characters.";
  return null;
}

export function validateStrongPassword(password: string): string | null {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (password.length > 128) return "Password must be at most 128 characters.";
  if (!/[A-Z]/.test(password)) return "Include at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Include at least one lowercase letter.";
  if (!/[0-9]/.test(password)) return "Include at least one number.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Include at least one special character.";
  return null;
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
