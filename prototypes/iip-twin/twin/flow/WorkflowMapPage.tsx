// The workflow map, inside the twin: every workflow drawn by who does each step, with the suggested fixes to approve,
// reject or comment on. The page is the same standalone file as workflow-map.html, so the two never drift apart.
import html from "@twin/workflow-map";

export default function WorkflowMapPage() {
  return (
    <div className="tw-map-page">
      <iframe title="Workflow map" srcDoc={html} className="tw-map-frame" />
    </div>
  );
}
