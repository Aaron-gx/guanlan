"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/** 「记入验证本」：把卦象/签文的断语以预注册形式锁定到验证本，
 * 事后回填应验结果即可统计命中率。可关联（也可不关联）档案人物。 */

interface PersonOpt {
  id: number;
  name: string;
}

export default function RecordVerify({
  source,
  question,
  summary,
  allowPerson = true,
}: {
  source: string; // liuyao / meihua / qimen / heming / fengshui …
  question: string;
  summary: string;
  allowPerson?: boolean;
}) {
  const [persons, setPersons] = useState<PersonOpt[]>([]);
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState<string>("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && allowPerson && persons.length === 0) {
      api.get<PersonOpt[]>("/api/person").then((l) => setPersons(l)).catch(() => setPersons([]));
    }
  }, [open, allowPerson, persons.length]);

  async function lock() {
    setBusy(true);
    setErr("");
    try {
      await api.post("/api/verify/prediction", {
        source,
        question,
        summary,
        person_id: personId ? Number(personId) : null,
      });
      setDone(true);
      setOpen(false);
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <span className="text-[0.8125rem] text-[var(--wx-wood)] flex items-center gap-[4px]">
        <span className="ms-icon" style={{ fontSize: 15 }}>lock</span>
        已锁定到验证本 ·{" "}
        <a href="/verify" className="text-[var(--brand)] no-underline">去回填结果</a>
      </span>
    );
  }

  return (
    <div className="flex flex-col items-end gap-[6px]">
      {!open ? (
        <button
          type="button"
          className="btn btn-ghost !h-8 text-[0.8125rem]"
          onClick={() => setOpen(true)}
        >
          <span className="ms-icon" style={{ fontSize: 15 }}>lock</span> 记入验证本
        </button>
      ) : (
        <div className="panel p-[10px_12px] flex flex-wrap items-center gap-[8px] !rounded-[8px]">
          {allowPerson && (
            <select className="field !h-8 text-[0.8125rem]" value={personId} onChange={(e) => setPersonId(e.target.value)}>
              <option value="">不关联人物</option>
              {persons.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
          <button type="button" className="btn !h-8 text-[0.8125rem]" onClick={lock} disabled={busy}>
            {busy ? "锁定中…" : "锁定记录（防改）"}
          </button>
          <button type="button" className="btn btn-ghost !h-8 text-[0.8125rem]" onClick={() => setOpen(false)}>
            取消
          </button>
          <span className="w-full text-[0.75rem] text-[var(--color-ink-3)]">
            断语将按当前内容加锁存档（预注册），之后只能回填应验结果，不能改写。
          </span>
        </div>
      )}
      {err && <span role="alert" className="text-[0.8125rem] text-[var(--color-danger)]">{err}</span>}
    </div>
  );
}
