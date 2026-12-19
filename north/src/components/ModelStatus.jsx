import { useRetrieverStatus } from "../lib/ai/retriever";

/** A dot + label showing whether the on-device embedding model is ready. */
function ModelStatus({ compact = false }) {
  const status = useRetrieverStatus();
  let label;
  if (status.model === "ready") label = compact ? "Semantic on" : "On-device model ready";
  else if (status.model === "loading")
    label = `Loading model ${status.progress ? `${Math.round(status.progress * 100)}%` : "…"}`;
  else if (status.model === "unsupported" || status.model === "error") label = "Keyword search only";
  else label = "Keyword search";
  return (
    <span className={`model-status is-${status.model}`}>
      <span className="model-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export default ModelStatus;
