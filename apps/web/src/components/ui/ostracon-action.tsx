"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { IconBallpen, IconPencil } from "@tabler/icons-react";

export default function OstraconAction() {
  // Hooks
  const pathname = usePathname();

  return (
    <Link
      href={`/post/new`}
      aria-label="New post"
      className={`press fixed pr-0.5 grid place-content-center w-14 h-14 rounded-full bg-coral text-on-coral shadow-write hover:bg-coral/90 z-50`}
      style={{
        bottom: "65px",
        right: "15px",
      }}
    >
      <IconBallpen size={30} strokeWidth={1.5} aria-hidden="true" />
    </Link>
  );
}
