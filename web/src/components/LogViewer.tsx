"use client";

import { useEffect, useRef } from "react";

export function LogViewer({ lines }: { lines: string[] }) {
  const scroller = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const node = scroller.current;
    if (!node) {
      return;
    }
    const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
    if (nearBottom) {
      node.scrollTop = node.scrollHeight;
    }
  }, [lines]);

  return (
    <pre
      ref={scroller}
      className="h-56 overflow-auto rounded-xl bg-[#243028] p-3 font-mono text-[11px] leading-5 text-emerald-100 sm:h-80 sm:p-4 sm:text-xs"
    >
      {lines.length ? lines.join("\n") : "No log lines yet."}
    </pre>
  );
}
