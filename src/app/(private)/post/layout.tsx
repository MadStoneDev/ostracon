import React from "react";

/** Post pages: one reading column (640px), centred. */
export default function PostLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <div className="mx-auto flex w-full max-w-column flex-grow flex-col">{children}</div>;
}
