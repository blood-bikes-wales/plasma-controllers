import { apiFetch } from "~/lib/api-client";

export const LOCATION_SHARE_TOKEN_HEADER = "X-Location-Share-Token";

export type LocationShareStatus =
  | "pending"
  | "submitted"
  | "expired"
  | "revoked";

export type LocationSharePin = {
  latitude: number;
  longitude: number;
  submittedAt: string;
};

export type LocationShare = {
  id: string;
  status: LocationShareStatus;
  expiresAt: string;
  pin: LocationSharePin | null;
};

export type MintedLocationShare = {
  id: string;
  token: string;
  expiresAt: string;
};

export async function createLocationShare(): Promise<MintedLocationShare> {
  return apiFetch<MintedLocationShare>("/location-shares", { method: "POST" });
}

export async function getLocationShare(id: string): Promise<LocationShare> {
  return apiFetch<LocationShare>(`/location-shares/${id}`);
}

export async function revokeLocationShare(id: string): Promise<void> {
  await apiFetch<void>(`/location-shares/${id}`, { method: "DELETE" });
}

export async function getPublicLocationShare(
  token: string,
): Promise<{ expiresAt: string }> {
  return apiFetch<{ expiresAt: string }>("/public/location-share", {
    skipAuth: true,
    headers: { [LOCATION_SHARE_TOKEN_HEADER]: token },
  });
}

export async function submitLocationSharePin(
  token: string,
  latitude: number,
  longitude: number,
): Promise<void> {
  await apiFetch<void>("/public/location-share/pin", {
    skipAuth: true,
    method: "POST",
    headers: { [LOCATION_SHARE_TOKEN_HEADER]: token },
    body: JSON.stringify({ latitude, longitude }),
  });
}

export function locationShareUrl(token: string): string {
  return `${window.location.origin}/locate#${token}`;
}

export function tokenFromLocationHash(hash: string): string | null {
  const token = hash.replace(/^#/, "").trim();
  return token === "" ? null : token;
}
