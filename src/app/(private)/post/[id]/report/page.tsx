import React from "react";

import SingleUser from "@/components/feed/single-user";
import ReportForm from "@/components/ui/report-form";

export default async function ReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // Variables
  const userId = (await params).id;

  return (
    <div className={`grid z-0 text-ink`}>
      <section
        className={`pb-4 border-b border-rule`}
      >
        <h1 className={`font-reading text-xl font-semibold`}>Report</h1>
      </section>

      <section className={`py-4 scale-90`}>
        <SingleUser userId={userId} referenceOnly={true} />
      </section>

      <section
        className={`pt-4 pb-[70px] border-t border-rule`}
      >
        <h2 className={`text-ui-lg font-semibold`}>Why are you reporting this user?</h2>
        <ReportForm userId={userId} />
      </section>
    </div>
  );
}
