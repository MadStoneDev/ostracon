"use client";

import React, { ReactNode } from "react";
import Link from "next/link";
import { LinkProps } from "next/link";

interface BaseButtonProps {
  title: string;
  indicator: ReactNode;
  direction?: "left" | "right";
  active?: boolean;
  disabled?: boolean;
  className?: string;
}

interface ButtonAsButtonProps extends BaseButtonProps {
  href?: never;
  type: "button";
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

interface ButtonAsSubmitProps extends BaseButtonProps {
  href?: never;
  type: "submit";
  onClick?: never;
}

interface ButtonAsLinkProps extends BaseButtonProps, Omit<LinkProps, "href"> {
  href: string;
  type?: never;
  onClick?: never;
}

type ButtonProps =
  | ButtonAsButtonProps
  | ButtonAsSubmitProps
  | ButtonAsLinkProps;

export default function BigButton({
  title = "Posted",
  indicator,
  direction = "right",
  active = false,
  type = "button",
  disabled = false,
  className = "",
  href,
  onClick,
}: ButtonProps) {
  const baseClassName = `group cursor-pointer inline-flex ${
    direction === "left" ? "flex-row-reverse" : "flex-row"
  } items-center min-h-tap ${
    active ? "bg-coral text-on-coral" : "text-ink hover:bg-sand"
  } press rounded-pill font-sans text-ui font-semibold disabled:pointer-events-none disabled:opacity-50`;

  const contents = (
    <>
      <span className="px-3">{title}</span>
      <div
        className={`p-2 grid place-content-center size-11 rounded-full ${
          active ? "bg-coral-tint text-ink" : "group-hover:bg-coral-tint group-hover:text-ink"
        } text-ui font-semibold overflow-hidden transition-colors duration-160 ease-out motion-reduce:transition-none`}
      >
        {indicator}
      </div>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={`${baseClassName} ${className}`}>
        {contents}
      </Link>
    );
  }

  return (
    <button
      type={type}
      className={`${baseClassName} ${className}`}
      disabled={disabled}
      onClick={onClick}
    >
      {contents}
    </button>
  );
}
