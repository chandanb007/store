import React,{ useState } from "react";
import { Loader2 } from "lucide-react";

// The delivery-address form shared by checkout and the account page.

export const MAX_ADDRESSES = 5;

export const STATES = [
  "Andaman and Nicobar Islands","Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chandigarh","Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jammu and Kashmir",
  "Jharkhand","Karnataka","Kerala","Ladakh","Lakshadweep","Madhya Pradesh","Maharashtra","Manipur","Meghalaya",
  "Mizoram","Nagaland","Odisha","Puducherry","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura",
  "Uttar Pradesh","Uttarakhand","West Bengal",
];

export const EMPTY_ADDRESS = {
  type: "HOME",
  label: "",
  firstName: "",
  lastName: "",
  mobile: "",
  address1: "",
  address2: "",
  city: "",
  state: "",
  country: "India",
  postalCode: "",
  isDefault: false,
};

// Same rules as the server, checked as the shopper types.
export const validateAddress = (form) => {
  const errors = {};
  if (!form.firstName.trim()) errors.firstName = "Enter the recipient's first name.";
  if (!/^[6-9]\d{9}$/.test(form.mobile.trim())) errors.mobile = "Enter a 10-digit mobile number.";
  if (form.address1.trim().length < 3) errors.address1 = "Enter the house number and street.";
  if (form.city.trim().length < 2) errors.city = "Enter the city.";
  if (form.state.trim().length < 2) errors.state = "Choose the state.";
  if (!/^[1-9]\d{5}$/.test(form.postalCode.trim())) errors.postalCode = "Enter a 6-digit PIN code.";
  return errors;
};

const Field = ({ label,name,error,optional,children }) => (
  <div className="space-y-1">
    <label htmlFor={`addr-${name}`} className="block text-xs font-semibold text-stone-600 dark:text-stone-300">
      {label} {optional && <span className="font-normal text-stone-400">(optional)</span>}
    </label>
    {children}
    {error && <p id={`addr-${name}-error`} className="text-[11px] text-red-600">{error}</p>}
  </div>
);

const inputClass = (error) =>
  `w-full px-3 py-2 text-sm rounded-lg border bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-gold-500/30 ${error ? "border-red-400" : "border-stone-300 dark:border-stone-700"}`;

export const AddressForm = ({ initial,onSave,onCancel,saving,canBeDefault,submitLabel = "Save address" }) => {
  const [form,setForm] = useState({ ...EMPTY_ADDRESS,...initial });
  const [errors,setErrors] = useState({});
  const [touched,setTouched] = useState(false);

  const set = (name,value) => {
    const next = { ...form,[name]: value };
    setForm(next);
    if (touched) setErrors(validateAddress(next));
  };

  const submit = (event) => {
    event.preventDefault();
    const found = validateAddress(form);
    setTouched(true);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`addr-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    onSave({
      ...form,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      mobile: form.mobile.trim(),
      address1: form.address1.trim(),
      address2: form.address2.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      postalCode: form.postalCode.trim(),
      label: form.label.trim(),
    });
  };

  const input = (name,props = {}) => (
    <input
      id={`addr-${name}`}
      name={name}
      value={form[name] ?? ""}
      onChange={(e) => set(name,e.target.value)}
      aria-invalid={Boolean(errors[name])}
      aria-describedby={errors[name] ? `addr-${name}-error` : undefined}
      className={inputClass(errors[name])}
      {...props}
    />
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-4 p-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950/40">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="First name" name="firstName" error={errors.firstName}>{input("firstName",{ autoComplete: "given-name" })}</Field>
        <Field label="Last name" name="lastName" optional>{input("lastName",{ autoComplete: "family-name" })}</Field>
        <Field label="Mobile number" name="mobile" error={errors.mobile}>
          {input("mobile",{ inputMode: "numeric",maxLength: 10,autoComplete: "tel-national",placeholder: "10 digits" })}
        </Field>
        <Field label="PIN code" name="postalCode" error={errors.postalCode}>
          {input("postalCode",{ inputMode: "numeric",maxLength: 6,autoComplete: "postal-code" })}
        </Field>
        <div className="sm:col-span-2">
          <Field label="House no., building, street" name="address1" error={errors.address1}>{input("address1",{ autoComplete: "address-line1" })}</Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Area, landmark" name="address2" optional>{input("address2",{ autoComplete: "address-line2" })}</Field>
        </div>
        <Field label="City" name="city" error={errors.city}>{input("city",{ autoComplete: "address-level2" })}</Field>
        <Field label="State" name="state" error={errors.state}>
          <select
            id="addr-state"
            value={form.state}
            onChange={(e) => set("state",e.target.value)}
            aria-invalid={Boolean(errors.state)}
            className={inputClass(errors.state)}
            autoComplete="address-level1"
          >
            <option value="">Choose a state</option>
            {/* Keep an older saved value that isn't in the list */}
            {form.state && !STATES.includes(form.state) && <option value={form.state}>{form.state}</option>}
            {STATES.map((state) => <option key={state} value={state}>{state}</option>)}
          </select>
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-stone-600 dark:text-stone-300 mr-1">Address type</span>
        {[["HOME","Home"],["OFFICE","Work"],["OTHER","Other"]].map(([value,label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={form.type === value}
            onClick={() => set("type",value)}
            className={`px-3 py-1 rounded-full text-xs font-semibold border ${form.type === value ? "bg-stone-900 text-white border-stone-900 dark:bg-stone-100 dark:text-stone-900" : "border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {canBeDefault && (
        <label className="flex items-center gap-2 text-sm text-stone-700 dark:text-stone-200 cursor-pointer">
          <input type="checkbox" checked={form.isDefault} onChange={(e) => set("isDefault",e.target.checked)} className="w-4 h-4 accent-gold-600" />
          Use as my default address
        </label>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm font-semibold text-stone-600 dark:text-stone-300 border border-stone-300 dark:border-stone-700">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 disabled:opacity-60">
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
};

// Display helpers for a saved address.
export const ADDRESS_TYPE_LABEL = { HOME: "Home",OFFICE: "Work",OTHER: "Other" };
export const addressName = (address) => [address.firstName,address.lastName].filter(Boolean).join(" ");
export const addressLine = (address) =>
  `${[address.address1,address.address2].filter(Boolean).join(", ")}, ${address.city}, ${address.state} ${address.postalCode}`;
// A saved address as the form's starting values (nulls become "").
export const addressToForm = (address) => ({
  ...address,
  lastName: address.lastName ?? "",
  address2: address.address2 ?? "",
  label: address.label ?? "",
});
