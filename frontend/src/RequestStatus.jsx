import React from "react";
import { useText } from "./shared";

export default function RequestStatus({ request }) {
  const t = useText();
  return request.error ? (
    <div role="alert">
      {t("Data unavailable.", "डेटा उपलब्ध नहीं है।")}{" "}
      <button onClick={request.retry}>{t("Retry", "फिर कोशिश करें")}</button>
    </div>
  ) : (
    <p role="status">{t("Loading…", "लोड हो रहा है…")}</p>
  );
}
