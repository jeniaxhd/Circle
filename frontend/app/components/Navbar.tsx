"use client";

import { useEffect, useState } from "react";
import Link from "next/link.js";
import React from "react";
import Image from "next/image";
import MainLogo from "../MainLogo.png";
import MobileMenu from "./MobileMenu";
import HomeLogo from "../../public/home.png";
import FriendsLogo from "../../public/friends.png";
import CirclesLogo from "../../public/groups.png";
import { usePathname, useRouter } from "next/navigation";
import ProfileLogo from "../../public/noAvatar.png";
import LoginLogo from "../../public/login.png";
import { authenticatedFetch, endSession } from "../lib/auth";

const accountButtonClass =
  "flex h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 hover:bg-gray-100";

export default function Navbar() {
  const [user, setUser] = useState<{ id: number; name: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const router = useRouter();
  const pathname = usePathname();

  async function logout() {
    if (logoutPending) return;
    setLogoutPending(true);
    setLogoutError("");
    try {
      await endSession();
      setUser(null);
      setMenuOpen(false);
      router.replace("/login");
    } catch {
      setLogoutError("Could not log out. Please try again.");
    } finally {
      setLogoutPending(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    async function loadUser() {
      const response = await authenticatedFetch("/auth/me", { signal: controller.signal });
      const currentUser = response?.ok ? await response.json() : null;
      if (!controller.signal.aborted) setUser(currentUser);
    }
    loadUser().catch(() => {
      if (!controller.signal.aborted) setUser(null);
    });
    return () => controller.abort();
  }, [pathname]);
  return (
    <div className="h-24 flex items-center justify-between">
      <div className="flex justify-center max-md:-ml-4 max-md:min-w-0 max-md:flex-1 md:w-[20%] md:mx-auto md:justify-start">
        <Link href="/">
          <Image
            src={MainLogo}
            width={160}
            height={90}
            style={{ maxWidth: "100%", height: "auto" }}
            alt="Main Logo Circles"
            loading="eager"
          />
        </Link>
      </div>
      <div className="hidden md:flex w-[50%]">
        <div className="flex gap-6 text-gray-">
          <Link href="/" className="flex gap-2 items-center">
            <Image
              src={HomeLogo}
              width={16}
              height={90}
              alt="homeLogo"
              className="w-4 h-4"
            ></Image>
            <span>Home</span>
          </Link>
          <Link href="/" className="flex gap-2 items-center">
            <Image
              src={FriendsLogo}
              width={16}
              height={90}
              alt="friendsLogo"
              className="w-4 h-4"
            ></Image>
            <span>Friends</span>
          </Link>
          <Link href="/MyCircles" className="flex gap-2 items-center">
            <Image
              src={CirclesLogo}
              width={16}
              height={90}
              alt="circlesLogo"
              className="w-4 h-4"
            ></Image>
            <span>Circles</span>
          </Link>
        </div>
      </div>
      <div className="shrink-0 md:w-[30%] flex items-center justify-end">
        <div className="relative hidden md:block">
          {user ? (
            <>
              <button
                type="button"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
                className={accountButtonClass}
              >
                <Image
                  src={ProfileLogo}
                  width={28}
                  height={28}
                  alt=""
                  className="h-7 w-7 rounded-full"
                />
                <span>{user.name}</span>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
              </button>

              {menuOpen && (
                <div
                  className="absolute right-0 top-full z-20 mt-2 w-48
                          rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
                >
                  <Link
                    href={`/profile/${user.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-md px-3 py-2 hover:bg-gray-100"
                  >
                    My profile
                  </Link>
                  <button
                    type="button"
                    onClick={logout}
                    disabled={logoutPending}
                    className="w-full rounded-md px-3 py-2 text-left text-red-600
                         hover:bg-red-50"
                  >
                    {logoutPending ? "Logging out…" : "Log out"}
                  </button>
                  {logoutError && <p role="alert" className="px-3 py-2 text-sm text-red-600">{logoutError}</p>}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2 whitespace-nowrap">
              <Link href="/login" className={accountButtonClass}>
                <Image src={LoginLogo} alt="" width={20} height={20} />
                Log in/Register
              </Link>
            </div>
          )}
        </div>

        <MobileMenu />
      </div>
    </div>
  );
}
function authVer() {
  throw new Error("Function not implemented.");
}
