"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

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
