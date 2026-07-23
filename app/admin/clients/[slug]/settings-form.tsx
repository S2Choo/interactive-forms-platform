"use client";

import { useState, useTransition } from "react";
import type { ClientRow } from "@/lib/supabase";
import { provisionClientUser, setUserActive, updateClientSettings, type ActionResult } from "./actions";

interface UserRow { id: string; email: string; active: boolean; created_at: string }

export default function ClientSettingsForm({ client, users }: { client: ClientRow; users: UserRow[] }) {
  const [saveMsg, setSaveMsg] = useState<ActionResult | null>(null);
  const [userMsg, setUserMsg] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="admin-grid">
      {/* --- Settings --- */}
      <form
        className="form-card"
        action={(fd) => startTransition(async () => setSaveMsg(await updateClientSettings(client.slug, fd)))}
      >
        <h2>Notification &amp; delivery settings</h2>
        <div className="field">
          <label htmlFor="notification_emails">Who gets notified (comma-separated emails)</label>
          <input id="notification_emails" name="notification_emails"
            defaultValue={client.notification_emails.join(", ")}
            placeholder="owner@business.com, manager@business.com" />
        </div>
        <div className="field">
          <label>Delivery mode</label>
          <div className="choice-group">
            <label className="choice">
              <input type="radio" name="delivery_mode" value="pdf" defaultChecked={client.attach_pdf} />
              <span>Email with PDF attached + secure link</span>
            </label>
            <label className="choice">
              <input type="radio" name="delivery_mode" value="link" defaultChecked={!client.attach_pdf} />
              <span>Secure link only (recommended for SSN/financial forms)</span>
            </label>
          </div>
        </div>
        <div className="field">
          <label htmlFor="retention_days">Data retention (days)</label>
          <input id="retention_days" name="retention_days" type="number" min={30} max={3650}
            defaultValue={client.retention_days} />
        </div>
        <div className="field">
          <label className="choice" style={{ maxWidth: 320 }}>
            <input type="checkbox" name="active" defaultChecked={client.active} />
            <span>Form is accepting submissions</span>
          </label>
        </div>
        {saveMsg && <p className={saveMsg.ok ? "form-ok" : "form-error"}>{saveMsg.message}</p>}
        <button className="submit-btn" disabled={pending}>Save settings</button>
      </form>

      {/* --- Employee accounts --- */}
      <div className="form-card">
        <h2>Dashboard accounts</h2>
        <p className="muted">Employees sign in at <code>/login</code> and see only this client&apos;s submissions.</p>
        <table className="data-table">
          <thead><tr><th>Email</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>{u.active ? "Active" : "Deactivated"}</td>
                <td>
                  <button
                    className="link-btn"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => setUserMsg(await setUserActive(client.slug, u.id, !u.active)))
                    }
                  >
                    {u.active ? "Deactivate" : "Re-activate"}
                  </button>
                </td>
              </tr>
            ))}
            {!users.length && <tr><td colSpan={3}><em>No accounts yet.</em></td></tr>}
          </tbody>
        </table>

        <form
          style={{ marginTop: 16 }}
          action={(fd) => startTransition(async () => setUserMsg(await provisionClientUser(client.slug, fd)))}
        >
          <div className="field">
            <label htmlFor="new-user-email">Add employee account</label>
            <input id="new-user-email" name="email" type="email" placeholder="employee@business.com" required />
          </div>
          {userMsg && (
            <p className={userMsg.ok ? "form-ok" : "form-error"}>
              {userMsg.message}
              {userMsg.tempPassword && (
                <>
                  <br />Temporary password (share securely — shown once):{" "}
                  <code>{userMsg.tempPassword}</code>
                </>
              )}
            </p>
          )}
          <button className="submit-btn secondary" disabled={pending}>Create account</button>
        </form>
      </div>
    </div>
  );
}
