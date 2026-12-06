import { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/hooks/useConfirm";
import { supabase } from "@/integrations/supabase/client";

type CodeRow = {
  id: string;
  code: string;
  max_uses: number;
  uses: number;
  uses_left: number;
  expires_at: string | null;
  note: string | null;
  created_at: string;
};
type LogRow = {
  code: string;
  license_ref: string;
  tier: string;
  hours: number;
  created_at: string;
};
type RpcResult = { data: unknown; error: { message: string } | null };

// The redeem functions are owner-only database functions, so they are not in the generated types.
const rpc = (name: string, args?: Record<string, unknown>) =>
  (
    supabase as unknown as {
      rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<RpcResult>;
    }
  ).rpc(name, args);

const ODDS: [string, string, string][] = [
  ["No win", "25%", "0 hours, mocking message"],
  ["Small", "35%", "6 to 12 hours"],
  ["Medium", "25%", "12 to 24 hours"],
  ["Big", "12%", "24 to 35 hours"],
  ["Jackpot", "3%", "36 hours"],
];

const when = (value: string | null) => (value ? new Date(value).toLocaleString() : "Never");

export function RedeemCodesPanel() {
  const confirm = useConfirm();
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [maxUses, setMaxUses] = useState("50");
  const [expires, setExpires] = useState("");
  const [note, setNote] = useState("");
  const [fresh, setFresh] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    const [list, history] = await Promise.all([
      rpc("owner_redeem_codes_list"),
      rpc("owner_redeem_log", { p_limit: 100 }),
    ]);
    if (list.error || history.error) {
      setFailed(true);
    } else {
      setCodes((list.data as CodeRow[]) ?? []);
      setLog((history.data as LogRow[]) ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Code copied");
    } catch {
      toast.error("Could not copy. Select the code and copy it by hand.");
    }
  };

  const create = async () => {
    const uses = Number.parseInt(maxUses, 10);
    if (!Number.isInteger(uses) || uses < 1 || uses > 100000) {
      toast.error("Max uses must be a whole number from 1 to 100000.");
      return;
    }
    setBusy(true);
    const result = await rpc("owner_redeem_code_create", {
      p_code: code.trim(),
      p_max_uses: uses,
      p_expires_at: expires ? new Date(expires).toISOString() : null,
      p_note: note.trim() || null,
    });
    setBusy(false);
    if (result.error) {
      toast.error(result.error.message || "Could not create the code.");
      return;
    }
    setFresh(String(result.data));
    setCode("");
    setNote("");
    toast.success("Code created");
    void load();
  };

  const remove = async (row: CodeRow) => {
    const yes = await confirm({
      title: "Delete this code?",
      description: `${row.code} has ${row.uses_left} uses left. Players who already used it keep their result.`,
      confirmText: "Delete code",
      danger: true,
    });
    if (!yes) return;
    setBusy(true);
    const result = await rpc("owner_redeem_code_delete", { p_id: row.id });
    setBusy(false);
    if (result.error) toast.error(result.error.message || "Could not delete the code.");
    else toast.success("Code deleted");
    void load();
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card/60 p-5">
        <h2 className="text-xl font-bold">Redeem codes and spin wheel</h2>
        <p className="my-3 text-sm text-muted-foreground">
          A player with a code spins the wheel once. The result is rolled on the server and adds
          hours to their key. One key can use a code once. When the last use is taken, the code
          deletes itself.
        </p>
        <div className="grid gap-2 sm:grid-cols-5">
          {ODDS.map(([name, chance, detail]) => (
            <div key={name} className="rounded-xl border border-border bg-card px-3 py-2">
              <div className="text-sm font-semibold">{name}</div>
              <div className="text-xs text-primary-ink">{chance}</div>
              <div className="text-xs text-muted-foreground">{detail}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card/60 p-5">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">
          New code
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Code (leave empty to generate one)
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="RV-XXXXXXXX"
              maxLength={32}
              autoCapitalize="characters"
              spellCheck={false}
            />
          </label>
          <label className="text-sm">
            How many different players can use it
            <Input
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
              placeholder="50"
            />
          </label>
          <label className="text-sm">
            Expires (optional)
            <Input
              type="datetime-local"
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Note for you (optional)
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              placeholder="YouTube video 12"
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="button" disabled={busy} onClick={() => void create()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Create code
          </Button>
          {fresh && (
            <span className="flex items-center gap-2 rounded-xl border border-primary/40 px-3 py-2 text-sm">
              <code className="font-mono font-bold">{fresh}</code>
              <button
                type="button"
                aria-label="Copy the new code"
                className="touch-target rounded-lg p-1 hover:bg-card"
                onClick={() => void copy(fresh)}
              >
                <Copy className="size-4" />
              </button>
            </span>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card/60 p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Active codes ({codes.length})
          </h3>
          <Button type="button" variant="outline" disabled={loading} onClick={() => void load()}>
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            Could not read the codes. Sign in as the owner and refresh. If this keeps happening, the
            database migration has not been applied yet.
          </p>
        )}
        {!failed && !loading && codes.length === 0 && (
          <p className="text-sm text-muted-foreground">No active codes.</p>
        )}
        <div className="space-y-2">
          {codes.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-3 py-2"
            >
              <code className="font-mono text-sm font-bold">{row.code}</code>
              <button
                type="button"
                aria-label={`Copy ${row.code}`}
                className="touch-target rounded-lg p-1 hover:bg-background"
                onClick={() => void copy(row.code)}
              >
                <Copy className="size-4" />
              </button>
              <span className="text-sm">
                {row.uses} of {row.max_uses} used
                <span className="text-muted-foreground"> · {row.uses_left} left</span>
              </span>
              <span className="text-xs text-muted-foreground">Expires: {when(row.expires_at)}</span>
              {row.note && <span className="text-xs text-muted-foreground">{row.note}</span>}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ml-auto"
                disabled={busy}
                aria-label={`Delete ${row.code}`}
                onClick={() => void remove(row)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card/60 p-5">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Spin log (latest 100)
        </h3>
        {log.length === 0 ? (
          <p className="text-sm text-muted-foreground">No spins yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 pr-3">When</th>
                  <th className="py-1 pr-3">Code</th>
                  <th className="py-1 pr-3">Key ref</th>
                  <th className="py-1 pr-3">Result</th>
                </tr>
              </thead>
              <tbody>
                {log.map((row, index) => (
                  <tr key={`${row.created_at}-${index}`} className="border-t border-border">
                    <td className="py-1 pr-3 whitespace-nowrap">{when(row.created_at)}</td>
                    <td className="py-1 pr-3 font-mono">{row.code}</td>
                    <td className="py-1 pr-3 font-mono text-muted-foreground">{row.license_ref}</td>
                    <td className="py-1 pr-3">
                      {row.hours > 0 ? `+${row.hours} h (${row.tier})` : "No win"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
