import { useCallback, useEffect, useState } from "react";
import { Loader2, RotateCcw, Save, SlidersHorizontal } from "lucide-react";
import { Card } from "./Card";
import { extractApiError, apiClient } from "../services/apiClient";

export interface RuleThresholds {
  many_addresses_min_ips: number;
  many_addresses_window_minutes: number;
  shared_device_min_accounts: number;
  shared_device_window_minutes: number;
  txn_without_login_lookback_hours: number;
  activity_after_logout_enabled: boolean;
  burst_min_events: number;
  burst_window_minutes: number;
  quiet_gap_hours: number;
  work_hours_start: number;
  work_hours_end: number;
  access_download_window_minutes: number;
}

export interface RuleSettingsResponse {
  case_id: string;
  case_timezone: string;
  thresholds: RuleThresholds;
  defaults: RuleThresholds;
  rules: Array<{ rule_id: string; name: string; summary: string }>;
}

interface RulesSettingsPanelProps {
  caseId: string;
  onSettingsUpdated?: () => Promise<void>;
}

export function RulesSettingsPanel({
  caseId,
  onSettingsUpdated,
}: RulesSettingsPanelProps) {
  const [data, setData] = useState<RuleSettingsResponse | null>(null);
  const [draft, setDraft] = useState<RuleThresholds | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<RuleSettingsResponse>(
        `/cases/${caseId}/rule-settings`
      );
      setData(res.data);
      setDraft(res.data.thresholds);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(reset = false) {
    if (!draft) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.put<RuleSettingsResponse>(
        `/cases/${caseId}/rule-settings`,
        draft,
        { params: { reset_to_defaults: reset } }
      );
      setData(res.data);
      setDraft(res.data.thresholds);
      setNotice(
        reset
          ? "Rule settings reset to defaults. Click 'Find Connections & Insights' to re-apply."
          : "Rule settings saved! Click 'Find Connections & Insights' to re-check your timeline."
      );
      if (onSettingsUpdated) {
        await onSettingsUpdated();
      }
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  function numChange(key: keyof RuleThresholds, val: string) {
    const parsed = Number(val);
    if (Number.isNaN(parsed)) return;
    setDraft((prev) => (prev ? { ...prev, [key]: parsed } : prev));
  }

  return (
    <Card
      title="Pattern Rule Settings (R1–R8)"
      subtitle="Adjust how sensitive automatic pattern alerts are—every rule uses exact numbers and never guesses intent"
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving || !draft}
            onClick={() => void handleSave(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            disabled={saving || !draft}
            onClick={() => void handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>Save Thresholds</span>
          </button>
        </div>
      }
    >
      {loading || !draft ? (
        <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          <span>Loading rule thresholds…</span>
        </div>
      ) : (
        <div className="space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
              {notice}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <label className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="block font-bold text-slate-800">
                R1 · Min distinct IPs (30m)
              </span>
              <input
                type="number"
                min={2}
                max={20}
                value={draft.many_addresses_min_ips}
                onChange={(e) => numChange("many_addresses_min_ips", e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>

            <label className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="block font-bold text-slate-800">
                R2 · Accounts on 1 device (30m)
              </span>
              <input
                type="number"
                min={2}
                max={20}
                value={draft.shared_device_min_accounts}
                onChange={(e) => numChange("shared_device_min_accounts", e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>

            <label className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="block font-bold text-slate-800">
                R3 · Login lookback (hours)
              </span>
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={48}
                value={draft.txn_without_login_lookback_hours}
                onChange={(e) =>
                  numChange("txn_without_login_lookback_hours", e.target.value)
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>

            <label className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="block font-bold text-slate-800">
                R5 · Activity burst min events (5m)
              </span>
              <input
                type="number"
                min={3}
                max={200}
                value={draft.burst_min_events}
                onChange={(e) => numChange("burst_min_events", e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>

            <label className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="block font-bold text-slate-800">
                R6 · Quiet gap (hours)
              </span>
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={72}
                value={draft.quiet_gap_hours}
                onChange={(e) => numChange("quiet_gap_hours", e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="block font-bold text-slate-800">
                R7 · Working hours ({data?.case_timezone})
              </span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={draft.work_hours_start}
                  onChange={(e) => numChange("work_hours_start", e.target.value)}
                  className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
                <span>to</span>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={draft.work_hours_end}
                  onChange={(e) => numChange("work_hours_end", e.target.value)}
                  className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
              </div>
            </div>

            <label className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="block font-bold text-slate-800">
                R8 · Access to download (minutes)
              </span>
              <input
                type="number"
                min={1}
                max={240}
                value={draft.access_download_window_minutes}
                onChange={(e) =>
                  numChange("access_download_window_minutes", e.target.value)
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>

            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <input
                type="checkbox"
                checked={draft.activity_after_logout_enabled}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          activity_after_logout_enabled: e.target.checked,
                        }
                      : prev
                  )
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <div>
                <span className="block font-bold text-slate-800">
                  R4 · Flag activity after logout
                </span>
                <span className="text-[11px] text-slate-500">
                  Detect events logged after session logout
                </span>
              </div>
            </label>
          </div>

          {data && (
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-[11px] text-slate-600">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700">
                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" />
                <span>Active deterministic rules (R1–R8)</span>
              </div>
              <div className="grid gap-1 sm:grid-cols-2">
                {data.rules.map((r) => (
                  <div key={r.rule_id}>
                    <strong>{r.rule_id} ({r.name}):</strong> {r.summary}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
