import React from "react";
import { createRoot } from "react-dom/client";
import { UtabiApp } from "../src/components/UtabiApp";
import { WebUpdateNotice } from "../src/components/WebUpdateNotice";

if (!AbortSignal.any) {
  AbortSignal.any = signals => {
    const ctrl = new AbortController();
    for (const s of signals) {
      const stop = () => ctrl.abort(s.reason);
      if (s.aborted) { stop(); break; }
      s.addEventListener("abort", stop, { once: true, signal: ctrl.signal });
    }
    return ctrl.signal;
  };
}
if (!AbortSignal.timeout) {
  AbortSignal.timeout = ms => {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), ms);
    return ctrl.signal;
  };
}
createRoot(document.getElementById("root")).render(<>
  <UtabiApp />
  {process.env.NEXT_PUBLIC_WEB_BUILD && <WebUpdateNotice />}
</>);
