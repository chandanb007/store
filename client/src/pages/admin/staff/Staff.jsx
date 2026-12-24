import { useEffect, useState } from "react";
import { Copy, Plus, UserCog, X } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as staffService from "../../../services/admin/staffService.js";
import { panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";
import { Avatar } from "../../../components/Avatar.jsx";
import { StaffForm } from "./StaffForm.jsx";

const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";
const smallButton = secondaryButton.replace("px-4 py-2", "px-3 py-1.5").replace("text-sm", "text-xs");

const Invite = ({ invite, onClose }) => {
  const { addNotification } = useApp();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.link);
      addNotification("success", "Link copied.");
    } catch {
      addNotification("error", "The link couldn't be copied. Select it and copy it yourself.");
    }
  };
  return (
    <section role="status" className={`${panelClass} p-4 space-y-2 text-sm text-stone-700 dark:text-stone-300`}>
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-stone-900 dark:text-stone-100">
          {invite.emailed ? `We're emailing ${invite.name} a link to choose a password.` : `Send ${invite.name} this link to choose a password.`}
        </p>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
      </div>
      <p>{invite.emailed ? "If it doesn't arrive, you can send the link yourself." : "Email isn't set up yet, so nothing was sent to them."} It works once, for {invite.days} days. Anyone with the link can use the account, so send it only to {invite.name}.</p>
      <div className="flex gap-2">
        <input readOnly aria-label="Invitation link" value={invite.link} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs" />
        <button type="button" onClick={copy} className={secondaryButton}><Copy className="w-4 h-4" /> Copy</button>
      </div>
    </section>
  );
};

/** The owner's page for staff accounts and what each can open. */
export const Staff = () => {
  const { addNotification, currentUser } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // "new" or a member
  const [invite, setInvite] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      setData((await staffService.getTeam()).data.data);
      setError("");
    } catch (err) {
      setError(messageOf(err));
    }
  };
  useEffect(() => { load(); }, []);

  const act = async (request, after) => {
    setBusy(true);
    try {
      const { data: reply } = await request();
      addNotification("success", reply.message);
      after?.(reply);
    } catch (err) {
      addNotification("error", messageOf(err));
    }
    await load();
    setBusy(false);
  };
  const saved = (reply) => {
    addNotification("success", reply.message);
    if (reply.data.invite) setInvite({ ...reply.data.invite, name: reply.data.member.name });
    setEditing(null);
    load();
  };

  const labels = new Map(data?.areas.map((a) => [a.key, a.label]));
  const owners = data?.team.filter((m) => m.role === "ADMIN") ?? [];
  const staff = data?.team.filter((m) => m.role === "STAFF") ?? [];

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><UserCog className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Staff</h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">Give people their own sign-in, with only the parts of the admin panel they need.</p>
        </div>
        {data && !editing && <button type="button" onClick={() => { setEditing("new"); setInvite(null); }} className={primaryButton}><Plus className="w-4 h-4" /> Add staff</button>}
      </div>

      {error && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>}
      {!data && !error && <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>}
      {invite && <Invite invite={invite} onClose={() => setInvite(null)} />}
      {editing && <StaffForm key={editing.id ?? "new"} member={editing === "new" ? null : editing} areas={data.areas} onSaved={saved} onPhoto={load} onClose={() => setEditing(null)} />}

      {data && (
        <ul className={`${panelClass} divide-y divide-stone-200 dark:divide-stone-800 text-sm`}>
          {staff.length === 0 && <li className="p-5 text-stone-600 dark:text-stone-400">No staff yet. Add someone and choose what they can open.</li>}
          {staff.map((member) => (
            <li key={member.id} className="p-4 flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
              <Avatar photo={member.photo} className="w-10 h-10" />
              <div className="min-w-0 space-y-1.5">
                <p className="font-semibold text-stone-900 dark:text-stone-100 capitalize">
                  {member.name}
                  {!member.isEnabled && <span className="ml-2 text-xs text-red-700 dark:text-red-400">Switched off</span>}
                  {member.isEnabled && member.pending && <span className="ml-2 text-xs text-amber-700 dark:text-amber-400">Hasn't chosen a password yet</span>}
                </p>
                <p className="text-stone-600 dark:text-stone-400 break-all">{member.email}</p>
                <p className="flex flex-wrap gap-1.5">
                  {member.areas.map((key) => <span key={key} className="px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-xs text-stone-800 dark:text-stone-200">{labels.get(key)}</span>)}
                </p>
              </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {member.pending && member.isEnabled && (
                  <button type="button" disabled={busy} onClick={() => act(() => staffService.inviteStaff(member.id), (r) => setInvite({ ...r.data, name: member.name }))} className={smallButton}>Invite again</button>
                )}
                <button type="button" disabled={busy} onClick={() => { setEditing(member); window.scrollTo({ top: 0 }); }} className={smallButton}>Change</button>
                <button type="button" disabled={busy} onClick={() => act(() => staffService.setStaffEnabled(member.id, !member.isEnabled))} className={smallButton}>{member.isEnabled ? "Switch off" : "Switch on"}</button>
                <button type="button" disabled={busy} onClick={() => setRemoving(member)} className={`${smallButton} text-red-700! dark:text-red-400!`}>Remove</button>
              </div>
            </li>
          ))}
          {owners.map((member) => (
            <li key={member.id} className="p-4 flex items-start gap-3">
              <Avatar photo={member.photo} className="w-10 h-10" />
              <div className="min-w-0">
              <p className="font-semibold text-stone-900 dark:text-stone-100 capitalize">{member.name}{member.id === currentUser?.id && " (you)"}</p>
              <p className="text-stone-600 dark:text-stone-400 break-all">{member.email}</p>
              <p className="text-stone-600 dark:text-stone-400">Owner, can do everything</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {removing && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="remove-staff" className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 p-6 shadow-xl space-y-3 text-sm text-stone-700 dark:text-stone-300">
            <h2 id="remove-staff" className="text-base font-semibold text-stone-900 dark:text-stone-100">Remove {removing.name} from staff?</h2>
            <p>They lose access to the admin panel straight away. The account becomes an ordinary customer account and keeps its own orders. If they may come back, switch it off instead.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRemoving(null)} className={secondaryButton}>Cancel</button>
              <button type="button" autoFocus disabled={busy} onClick={() => act(() => staffService.removeStaff(removing.id), () => { setRemoving(null); setEditing(null); setInvite(null); })} className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold cursor-pointer">Remove</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
