import React from "react";

/** Home: one reading column (640px), centred. */
export default function ExploreLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <div className="mx-auto flex w-full max-w-column flex-grow flex-col">{children}</div>;
}
