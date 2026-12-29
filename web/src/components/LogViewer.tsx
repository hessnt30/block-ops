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
      className="h-80 overflow-auto rounded-xl bg-[#243028] p-4 font-mono text-xs leading-5 text-emerald-100"
    >
      {lines.length ? lines.join("\n") : "No log lines yet."}
    </pre>
  );
}
