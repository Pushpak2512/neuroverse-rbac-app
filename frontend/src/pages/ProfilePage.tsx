import { useEffect, useState } from "react";
import { KeyRound, UserCircle } from "lucide-react";

import { ApiError } from "../api/client";
import { changePassword, fetchProfile, updateProfile } from "../api/profile";
import PasswordInput from "../components/PasswordInput";
import StatusBadge from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import type { UserMe } from "../types";
import { validateFullName, validateStrongPassword } from "../utils/validators";

export default function ProfilePage() {
  const { user: contextUser, refreshUser } = useAuth();
  const [profile, setProfile] = useState<UserMe | null>(contextUser);

  const [fullName, setFullName] = useState(contextUser?.full_name ?? "");
  const [profileMsg, setProfileMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    let active = true;
    fetchProfile()
      .then((fresh) => {
        if (active) {
          setProfile(fresh);
          setFullName(fresh.full_name);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    const err = validateFullName(fullName);
    if (err) {
      setProfileMsg({ type: "error", text: err });
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateProfile(fullName.trim());
      setProfile(updated);
      setFullName(updated.full_name);
      await refreshUser();
      setProfileMsg({ type: "success", text: "Profile updated successfully." });
    } catch (error) {
      setProfileMsg({
        type: "error",
        text: error instanceof ApiError ? error.detail : "Failed to update profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);

    if (!currentPassword) {
      setPwMsg({ type: "error", text: "Current password is required." });
      return;
    }
    const pwErr = validateStrongPassword(newPassword);
    if (pwErr) {
      setPwMsg({ type: "error", text: pwErr });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: "error", text: "New password and confirm password do not match." });
      return;
    }

    setSavingPw(true);
    try {
      const res = await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwMsg({ type: "success", text: res.message });
    } catch (error) {
      setPwMsg({
        type: "error",
        text: error instanceof ApiError ? error.detail : "Failed to change password.",
      });
    } finally {
      setSavingPw(false);
    }
  };

  if (!profile) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          View your account status and roles, update your display name, or change your password.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Account Overview & Edit Full Name */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <UserCircle className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Account Details</h2>
          </div>

          {profileMsg && (
            <div
              className={`mt-4 rounded-lg border px-3.5 py-2.5 text-sm ${
                profileMsg.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {profileMsg.text}
            </div>
          )}

          <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="profile-name" className="block text-sm font-medium text-slate-700">
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Email address</label>
              <input
                type="email"
                value={profile.email}
                disabled
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Department <span className="text-xs font-normal text-slate-400">(read-only)</span>
                </label>
                <input
                  type="text"
                  value={profile.department ?? "Unassigned"}
                  disabled
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
                />
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-700">Account Status</span>
                <div className="mt-2.5">
                  <StatusBadge status={profile.status} />
                </div>
              </div>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-700">Assigned Roles</span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {profile.roles.map((role) => (
                  <span
                    key={role}
                    className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700"
                  >
                    {role}
                  </span>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Roles, department, and status can only be modified by an administrator.
              </p>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </form>
        </section>

        {/* Change Password */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <KeyRound className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Change Password</h2>
          </div>

          {pwMsg && (
            <div
              className={`mt-4 rounded-lg border px-3.5 py-2.5 text-sm ${
                pwMsg.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {pwMsg.text}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
            <PasswordInput
              id="current-pw"
              label="Current password"
              value={currentPassword}
              onChange={setCurrentPassword}
              autoComplete="current-password"
            />
            <PasswordInput
              id="new-pw"
              label="New password"
              value={newPassword}
              onChange={setNewPassword}
              autoComplete="new-password"
            />
            <p className="text-xs text-slate-500">
              At least 8 characters with uppercase, lowercase, number, and special character.
            </p>
            <PasswordInput
              id="confirm-pw"
              label="Confirm new password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
            />

            <button
              type="submit"
              disabled={savingPw}
              className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {savingPw ? "Updating..." : "Update Password"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
