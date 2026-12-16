import { cn } from "@/lib/utils";
import { ABOUT_EXAMPLES } from "@/lib/about";

/**
 * The example posts on the landing page and /info (F.31): an everyday post,
 * a vent and a serial story (src/lib/about.ts). Illustrations, not real
 * posts. `labelled` shows what each one is above it (for /info); on the
 * landing page they're decorative and the caller hides them from screen
 * readers.
 */
export function ExamplePosts({ labelled = false, className }: { labelled?: boolean; className?: string }) {
  const { everyday, vent, serial } = ABOUT_EXAMPLES;
  const card = "rounded-card-lg border border-rule bg-sheet p-5 shadow-raised";
  const kind = (text: string) =>
    labelled ? <span className="mb-1.5 block text-label uppercase text-coral-ink">{text}</span> : null;

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div>
        {kind(everyday.kind)}
        <article className={card}>
          <span className="text-ui-sm text-pencil">{everyday.byline}</span>
          <p className="mt-2 font-reading text-body-sm">{everyday.text}</p>
          <span className="mt-3 block text-ui-sm text-pencil">{everyday.meta}</span>
        </article>
      </div>
      <div className={labelled ? undefined : "ml-auto w-[94%]"}>
        {kind(vent.kind)}
        <article className={card}>
          <span className="text-ui-sm text-pencil">{vent.byline}</span>
          <p className="mt-2 font-reading text-body-sm">{vent.text}</p>
          <span className="mt-3 block text-ui-sm text-pencil">{vent.meta}</span>
        </article>
      </div>
      <div className={labelled ? undefined : "w-[88%]"}>
        {kind(serial.kind)}
        <article className={card}>
          <span className="text-label uppercase text-pencil">{serial.byline}</span>
          <p className="mt-2 font-reading text-title font-medium">{serial.title}</p>
          <span className="mt-1 block text-ui-sm text-pencil">{serial.meta}</span>
        </article>
      </div>
    </div>
  );
}
