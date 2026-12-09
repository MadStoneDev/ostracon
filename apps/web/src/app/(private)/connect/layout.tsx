import React from "react";

export const metadata = {
  title: "Connect | Ostracon",
  description: "Discover and join communities on Ostracon to connect with like-minded people.",
};

export default function ConnectLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
