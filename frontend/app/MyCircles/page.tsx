"use client";

import { useRouter } from "next/navigation";
import React, { FormEvent, useEffect, useState } from "react";
import Image from "next/image";
type Circle = {
  id: number;
  name: string;
  description: string | null;
  imageKey: string | null;
  createdAt: string;
};
export default function MyCircles() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [hasCircles, setHasCircles] = useState(false);
  const [message, setMessage] = useState("Loading circles…");
  const [circles, setCircles] = useState<Circle[]>([]);
  const [images, setImages] = useState<Record<number, string>>({});

  useEffect(() => {
    const token = sessionStorage.getItem("accessToken");
    if (!token) return;

    const controller = new AbortController();

    async function checkCircles() {
      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/circles`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok) return;

        const circles = await response.json();
        if (!controller.signal.aborted) {
          setHasCircles(Array.isArray(circles) && circles.length > 0);
        }
      } catch {
        // Keep the centered layout when membership cannot be checked.
      }
    }

    async function loadCircles() {
      const token = sessionStorage.getItem("accessToken");
      if (!token) {
        setMessage("Log in to see your circles.");
        return;
      }
      const resp = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/circles`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        setMessage("Please log in again.");
        return;
      }

      if (!resp.ok) {
        throw new Error("Could not load circles.");
      }

      const data: Circle[] = await resp.json();
      setCircles(data);
      setMessage(
        data.length === 0 ? "You haven't joined any circles yet." : "",
      );
      for (const circle of data) {
        if (!circle.imageKey) continue;

        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/circles/${circle.id}/image`,
          {
            cache: "no-store",
            headers: { Authorization: `Bearer ${token}` },
          },
        );

        if (response.ok) {
          const url = await response.text();

          setImages((previous) => ({
            ...previous,
            [circle.id]: url,
          }));
        }
      }
    }
    loadCircles().catch(() => setMessage("Could not load circles."));
    void checkCircles();
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = data.get("name");
    const description = data.get("description");
    const file = data.get("file");
    const token = sessionStorage.getItem("accessToken");

    if (!token) return;

    try {
      const resp = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/circles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name, description }),
      });

      if (!resp.ok) {
        throw new Error("Failed to create circle");
      }

      const circle = await resp.json();

      if (file instanceof File && file.size > 0) {
        try {
          const imageData = new FormData();
          imageData.append("file", file);
          const imageResp = await fetch(
            `${process.env.NEXT_PUBLIC_API_URL}/circles/${circle.id}/image`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
              },
              body: imageData,
            },
          );
          if (!imageResp.ok) {
            throw new Error("Circle created, but image upload failed");
          }
        } catch (error) {
          console.error(error);
          setError("Circle created, but image upload failed.");
        }
      }
      form.reset();
      router.replace("/");
    } catch (error) {
      console.error(error);
      setError("Failed to create circle.");
    }
  }

  return (
    <main
      className={`min-h-[calc(100dvh-6rem)] py-8 sm:py-12 ${hasCircles ? "lg:-mr-8 xl:-mr-24" : ""}`}
    >
      <header className={`mb-8 ${hasCircles ? "" : "text-center"}`}>
        <h1
          id="my-circles-title"
          className="text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl"
        >
          My circles
        </h1>
        {message && message !== "Loading circles…" && (
          <p role="status" className="mt-3 text-sm text-slate-600">
            {message}
          </p>
        )}
      </header>

      <div
        className={`grid items-start gap-8 ${hasCircles ? "lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.5fr)]" : ""}`}
      >
        {circles.length > 0 && (
          <ul
            aria-labelledby="my-circles-title"
            className="grid min-w-0 gap-4 sm:grid-cols-2 sm:gap-5"
          >
            {circles.map((circle) => (
              <li
                key={circle.id}
                className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
              >
                <div className="relative isolate grid aspect-[2/1] place-items-center overflow-hidden bg-linear-to-br from-slate-950 via-blue-950 to-blue-700">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-10 -bottom-28 h-64 w-64 rounded-full border border-blue-100/25 before:absolute before:inset-7 before:rounded-full before:border before:border-blue-100/20 after:absolute after:inset-14 after:rounded-full after:bg-blue-300/15"
                  />
                  <span
                    aria-hidden="true"
                    className="grid size-14 place-items-center rounded-2xl border border-white/30 bg-white/10 text-2xl font-semibold text-white"
                  >
                    {circle.name.trim().slice(0, 1).toUpperCase()}
                  </span>
                  {images[circle.id] && (
                    <Image
                      src={images[circle.id]}
                      alt={circle.name}
                      fill
                      unoptimized
                      loading="eager"
                      className="object-cover"
                    />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-5 sm:p-6">
                  <h2 className="wrap-anywhere text-xl leading-tight font-semibold tracking-tight text-slate-950">
                    {circle.name}
                  </h2>
                  <p className="mt-2 wrap-anywhere text-sm leading-6 text-slate-600 empty:hidden">
                    {circle.description}
                  </p>
                  <p className="mt-auto pt-5 text-xs leading-5 text-slate-500">
                    <span className="block border-t border-slate-100 pt-3">
                      Created{" "}
                      <time dateTime={circle.createdAt}>
                        {new Date(circle.createdAt).toLocaleString(undefined, {
                          dateStyle: "long",
                          timeStyle: "short",
                        })}
                      </time>
                    </span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <section
          aria-labelledby="create-circle-title"
          className={`w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm ${hasCircles ? "lg:col-start-2" : "mx-auto max-w-2xl"}`}
        >
          <header className="relative isolate overflow-hidden bg-linear-to-br from-slate-950 via-blue-950 to-blue-800 px-6 py-8 sm:px-8">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-32 -z-10 h-80 w-80 rounded-full border border-blue-200/20 before:absolute before:inset-8 before:rounded-full before:border before:border-blue-200/20 after:absolute after:inset-16 after:rounded-full after:bg-blue-400/20 sm:-right-16"
            />
            <h2
              id="create-circle-title"
              className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
            >
              Create a new circle
            </h2>
            <p className="mt-2 max-w-xs text-sm leading-6 text-blue-100">
              Set up a space to share posts, events, and memories.
            </p>
          </header>

          <form
            onSubmit={submit}
            className="grid gap-6 px-6 py-7 sm:px-8 sm:py-8"
          >
            <div className="grid gap-2">
              <label
                htmlFor="name"
                className="text-sm font-semibold text-slate-900"
              >
                Circle name
              </label>
              <input
                type="text"
                id="name"
                name="name"
                placeholder="e.g. Weekend hikers"
                required
                className="h-12 w-full rounded-xl border border-slate-300 px-4 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-100"
              />
            </div>

            <div className="grid gap-2">
              <label
                htmlFor="description"
                className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900"
              >
                Description
                <span className="text-xs font-normal text-slate-500">
                  Optional
                </span>
              </label>
              <input
                id="description"
                name="description"
                placeholder="What is this circle about?"
                className="h-12 w-full rounded-xl border border-slate-300 px-4 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-100"
              />
            </div>

            <div className="grid gap-2">
              <label
                htmlFor="file"
                className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900"
              >
                Cover image
                <span className="text-xs font-normal text-slate-500">
                  Optional
                </span>
              </label>
              <div className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/60 p-4">
                <input
                  type="file"
                  id="file"
                  name="file"
                  accept="image/png,image/jpeg"
                  aria-describedby="cover-image-hint"
                  className="block w-full min-w-0 cursor-pointer rounded-lg text-sm text-slate-700 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:font-semibold file:text-blue-800 hover:file:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                />
                <p
                  id="cover-image-hint"
                  className="mt-2 text-xs text-slate-600"
                >
                  PNG or JPEG up to 5 MB
                </p>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}

            <div className="border-t border-slate-200 pt-5">
              <button
                type="submit"
                className="h-12 w-full cursor-pointer rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Create circle
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
