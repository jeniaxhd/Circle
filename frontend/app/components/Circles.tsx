"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { authenticatedFetch } from "../lib/auth";

type Circle = {
  id: number;
  name: string;
  imageKey: string | null;
};
export default function Circles() {
  const [circles, setCircles] = useState<Circle[]>([]);
  const [message, setMessage] = useState("Loading circles…");
  const [images, setImages] = useState<Record<number, string>>({});

  useEffect(() => {
    async function loadCircles() {
      const resp = await authenticatedFetch("/circles");
      if (!resp) {
        setMessage("Log in to see your circles.");
        return;
      }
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

        const response = await authenticatedFetch(
          `/circles/${circle.id}/image`,
          { cache: "no-store" },
        );

        if (response?.ok) {
          const url = await response.text();

          setImages((previous) => ({
            ...previous,
            [circle.id]: url,
          }));
        }
      }
    }
    loadCircles().catch(() => setMessage("Could not load circles."));
  }, []);

  return (
    <div className="overflow-x-auto rounded-lg bg-white p-4 text-sm shadow-md">
      {message && <p>{message}</p>}

      <div className="flex gap-8">
        {circles.map((circle) => (
          <div key={circle.id} className="shrink-0">
            {images[circle.id] && (
              <Image
                src={images[circle.id]}
                alt={circle.name}
                width={64}
                height={64}
                unoptimized
                loading="eager"
                className="h-16 w-16 rounded-full object-cover"
              />
            )}

            <span>{circle.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
