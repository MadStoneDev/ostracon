import { Txt } from "@/components/ui";
import { highlightParts } from "@ostracon/shared/search";
import { useColors } from "@/theme/theme";
import type { ComponentProps } from "react";

/** Text with the searched words marked (coral tint, as Search.dc.html). */
export function Highlight({ text, query, ...rest }: { text: string; query: string } & Omit<ComponentProps<typeof Txt>, "children">) {
  const c = useColors();
  return (
    <Txt {...rest}>
      {highlightParts(text, query).map((p, i) =>
        p.match ? (
          <Txt key={i} variant={rest.variant} style={{ backgroundColor: c.coralTint, color: c.coralInk }}>
            {p.text}
          </Txt>
        ) : (
          p.text
        ),
      )}
    </Txt>
  );
}
