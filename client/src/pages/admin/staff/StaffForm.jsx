import { useState } from "react";
import * as staffService from "../../../services/admin/staffService.js";
import { Avatar } from "../../../components/Avatar.jsx";
import { PhotoButtons } from "../../../components/PhotoButtons.jsx";
import { removePhoto, uploadPhoto } from "../../../services/admin/customerService.js";
import { inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";

/** Adds a staff member, or changes the name and areas of one. */
export const StaffForm = ({ member, areas, onSaved, onPhoto, onClose }) => {
  const [photo, setPhoto] = useState(member?.photo ?? null);
  // Saved straight away, not with the rest of the form.
  const changePhoto = async (file) => {
    const { data } = await (file ? uploadPhoto(member.id, file) : removePhoto(member.id));
    setPhoto(data.data.photo);
    onPhoto();
  };
  const [form, setForm] = useState({ firstName: member?.firstName ?? "", lastName: member?.lastName ?? "", email: member?.email ?? "", areas: member?.areas ?? [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [customer, setCustomer] = useState(""); // the email already belongs to a customer: ask first

  const set = (name) => (e) => {
    setForm({ ...form, [name]: e.target.value });
    if (name === "email") setCustomer("");
  };
  const toggle = (key) => {
    setForm({ ...form, areas: form.areas.includes(key) ? form.areas.filter((a) => a !== key) : [...form.areas, key] });
    setError("");
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!form.areas.length) return setError("Choose at least one area.");
    setBusy(true);
    setError("");
    const { email, ...changes } = form;
    try {
      const response = member
        ? await staffService.updateStaff(member.id, changes)
        : await staffService.addStaff({ ...form, ...(customer ? { convert: true } : {}) });
      return onSaved(response.data);
    } catch (err) {
      const message = err.response?.data?.message || "This couldn't be saved. Please try again.";
      if (err.response?.status === 409 && !customer) setCustomer(message);
      else setError(message);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} noValidate className={`${panelClass} p-4 sm:p-5 space-y-4`}>
      <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">{member ? `Change ${member.name}` : "Add a staff member"}</h2>
      {member
        ? <div className="flex flex-wrap items-center gap-4"><Avatar photo={photo} className="w-16 h-16" /><PhotoButtons hasPhoto={Boolean(photo)} onUpload={changePhoto} onRemove={() => changePhoto(null)} className={secondaryButton} /></div>
        : <p className="text-sm text-stone-600 dark:text-stone-400">They can add their own photo under Your account, or you can once they are on the list.</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        <label><span className={labelClass}>First name</span><input autoFocus maxLength={60} value={form.firstName} onChange={set("firstName")} className={inputClass} /></label>
        <label><span className={labelClass}>Last name (optional)</span><input maxLength={60} value={form.lastName} onChange={set("lastName")} className={inputClass} /></label>
        <label className="sm:col-span-2">
          <span className={labelClass}>Email</span>
          <input type="email" maxLength={254} disabled={Boolean(member)} value={form.email} onChange={set("email")} className={inputClass} />
        </label>
      </div>
      <fieldset>
        <legend className={labelClass}>What can they work with?</legend>
        <div className="grid sm:grid-cols-2 gap-2">
          {areas.map(({ key, label, description }) => (
            <label key={key} className={`flex gap-3 p-3 rounded-xl border cursor-pointer ${form.areas.includes(key) ? "border-gold-500 bg-gold-500/10" : "border-stone-200 dark:border-stone-700"}`}>
              <input type="checkbox" checked={form.areas.includes(key)} onChange={() => toggle(key)} className="mt-0.5 w-4 h-4 shrink-0 accent-gold-600" />
              <span>
                <span className="block text-sm font-semibold text-stone-900 dark:text-stone-100">{label}</span>
                <span className="block text-xs text-stone-600 dark:text-stone-400">{description}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">Only you can manage staff, policy pages and notifications.</p>
      </fieldset>
      {customer && (
        <p role="alert" className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-sm">
          {customer} You can make it a staff account too. They keep their name and orders, but are signed out and have to choose a new password from the invitation.
        </p>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButton}>{busy ? "Saving…" : member ? "Save changes" : customer ? "Yes, make it a staff account" : "Add and invite"}</button>
        <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
      </div>
    </form>
  );
};
