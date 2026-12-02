import React, { useMemo, useState } from "react";
import { Copy, Pause, Play, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LogEntry } from "@/types";
import { cn } from "@/lib/utils";
import { translations } from "@/lib/i18n";

interface LogsViewProps {
  logs: LogEntry[];
  language: "ru" | "en";
  onClear: () => Promise<void>;
}

export const LogsView: React.FC<LogsViewProps> = ({ logs, language, onClear }) => {
  const t = translations[language];
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [paused, setPaused] = useState(false);
  const [frozenLogs, setFrozenLogs] = useState<LogEntry[] | null>(null);

  const sourceLogs = paused && frozenLogs ? frozenLogs : logs;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceLogs
      .filter((entry) => levelFilter === "all" || entry.level === levelFilter)
      .filter(
        (entry) =>
          !q ||
          entry.message.toLowerCase().includes(q) ||
          entry.source.toLowerCase().includes(q)
      )
      .slice(-400)
      .reverse();
  }, [sourceLogs, search, levelFilter]);

  const togglePause = () => {
    if (!paused) {
      setFrozenLogs([...logs]);
      setPaused(true);
    } else {
      setFrozenLogs(null);
      setPaused(false);
    }
  };

  const handleCopyAll = () => {
    const text = sourceLogs
      .map((l) => `[${l.timestamp}] [${l.source}] [${l.level}] ${l.message}`)
      .join("\n");
    navigator.clipboard.writeText(text);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{t.logs.title}</h2>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={togglePause}>
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {paused ? t.logs.resume : t.logs.pause}
          </Button>
          <Button variant="outline" size="sm" onClick={handleCopyAll}>
            <Copy className="h-3.5 w-3.5" />
            Copy
          </Button>
          <Button variant="outline" size="sm" onClick={onClear}>
            <Trash2 className="h-3.5 w-3.5" />
            {t.logs.clear}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={t.logs.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
          {["all", "info", "warning", "error", "debug"].map((lvl) => (
            <button
              key={lvl}
              onClick={() => setLevelFilter(lvl)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium uppercase cursor-pointer",
                levelFilter === lvl
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      <Card>
        <CardContent className="p-3">
          <div className="h-[500px] overflow-y-auto rounded-lg border bg-background/60 p-3 font-mono text-xs space-y-1">
            {filtered.length === 0 ? (
              <div className="text-center text-muted-foreground py-12">No logs yet</div>
            ) : (
              filtered.map((l) => (
                <div key={l.id} className="flex items-start gap-2 leading-relaxed">
                  <span className="text-muted-foreground shrink-0">{l.timestamp}</span>
                  <span
                    className={cn(
                      "uppercase font-semibold shrink-0 w-12",
                      l.level === "error"
                        ? "text-red-400"
                        : l.level === "warning"
                        ? "text-amber-400"
                        : l.level === "debug"
                        ? "text-zinc-500"
                        : "text-emerald-400"
                    )}
                  >
                    {l.level}
                  </span>
                  <span className="text-sky-400 shrink-0">[{l.source}]</span>
                  <span className="break-all text-foreground/90">{l.message}</span>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
