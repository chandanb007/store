import React, { useCallback, useEffect, useState } from "react";
import { Loader2, MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import * as addressService from "../services/public/addressService.js";
import {
  AddressForm,
  ADDRESS_TYPE_LABEL,
  MAX_ADDRESSES,
  addressLine,
  addressName,
  addressToForm,
} from "./AddressForm.jsx";

// The signed-in shopper's saved delivery addresses, as checkout uses them.
export const AddressBook = () => {
  const { currentUser, addNotification } = useApp();
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // null: list only, "new": adding, a number: editing that address.
  const [formMode, setFormMode] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const response = await addressService.getUserAddresses();
      setAddresses(response.data.data ?? []);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.message || "Your addresses couldn't be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const failed = (err, fallback) => addNotification("error", err.response?.data?.message || fallback);

  const save = async (form) => {
    setSaving(true);
    try {
      if (formMode === "new") await addressService.addAddress(form);
      else await addressService.updateAddress(formMode, form);
      addNotification("success", formMode === "new" ? "Address saved." : "Address updated.");
      setFormMode(null);
      await load();
    } catch (err) {
      failed(err, "The address couldn't be saved.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (address) => {
    if (!window.confirm(`Delete the address for ${addressName(address)}?`)) return;
    setBusyId(address.id);
    try {
      await addressService.deleteAddress(address.id);
      addNotification("success", "Address deleted.");
      await load();
    } catch (err) {
      failed(err, "The address couldn't be deleted.");
    } finally {
      setBusyId(null);
    }
  };

  const makeDefault = async (address) => {
    setBusyId(address.id);
    try {
      await addressService.updateAddress(address.id, { isDefault: true });
      await load();
    } catch (err) {
      failed(err, "The default address couldn't be changed.");
    } finally {
      setBusyId(null);
    }
  };

  const canAdd = addresses.length < MAX_ADDRESSES;

  return (
    <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-6 rounded-2xl shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
        <div>
          <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-white">Saved addresses</h2>
          <p className="text-xs text-stone-500">
            {addresses.length} of {MAX_ADDRESSES} saved. Your default address is picked first at checkout.
          </p>
        </div>
        {canAdd && formMode === null && !loading && !error && (
          <button
            type="button"
            onClick={() => setFormMode("new")}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-bold text-xs"
          >
            <Plus className="w-3.5 h-3.5" /> New address
          </button>
        )}
      </div>

      {loading && (
        <p className="flex items-center gap-2 text-sm text-stone-500 py-6">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading addresses…
        </p>
      )}

      {error && (
        <div className="text-sm text-red-600 py-4">
          {error}{" "}
          <button type="button" onClick={() => { setLoading(true); load(); }} className="underline font-semibold">
            Try again
          </button>
        </div>
      )}

      {!loading && !error && (
        <div className="space-y-3">
          {formMode === "new" && (
            <AddressForm
              initial={{ firstName: currentUser?.firstName ?? "", lastName: currentUser?.lastName ?? "", mobile: currentUser?.mobile ?? "" }}
              onSave={save}
              onCancel={() => setFormMode(null)}
              saving={saving}
              canBeDefault={addresses.length > 0}
            />
          )}

          {addresses.map((address) =>
            formMode === address.id ? (
              <AddressForm
                key={address.id}
                initial={addressToForm(address)}
                onSave={save}
                onCancel={() => setFormMode(null)}
                saving={saving}
                canBeDefault={!address.isDefault}
              />
            ) : (
              <div key={address.id} className="p-4 rounded-xl border border-stone-200 dark:border-stone-700 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-stone-900 dark:text-stone-100">{addressName(address)}</span>
                  <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    {address.label || ADDRESS_TYPE_LABEL[address.type] || address.type}
                  </span>
                  {address.isDefault && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Default</span>
                  )}
                </div>
                <p className="mt-1 text-stone-600 dark:text-stone-300">{addressLine(address)}</p>
                <p className="text-stone-500 text-xs mt-0.5">Phone {address.mobile}</p>
                <div className="flex flex-wrap gap-3 mt-2 text-xs font-semibold">
                  <button type="button" disabled={busyId === address.id} onClick={() => setFormMode(address.id)} className="inline-flex items-center gap-1 text-stone-600 dark:text-stone-300 hover:underline disabled:opacity-50">
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  {!address.isDefault && (
                    <button type="button" disabled={busyId === address.id} onClick={() => makeDefault(address)} className="inline-flex items-center gap-1 text-stone-600 dark:text-stone-300 hover:underline disabled:opacity-50">
                      <Star className="w-3 h-3" /> Make default
                    </button>
                  )}
                  <button type="button" disabled={busyId === address.id} onClick={() => remove(address)} className="inline-flex items-center gap-1 text-red-600 hover:underline disabled:opacity-50">
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </div>
            ),
          )}

          {addresses.length === 0 && formMode === null && (
            <div className="py-10 text-center space-y-3">
              <MapPin className="w-8 h-8 mx-auto text-stone-300" />
              <p className="text-sm text-stone-500">You haven't saved an address yet.</p>
              <button
                type="button"
                onClick={() => setFormMode("new")}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-bold text-xs"
              >
                <Plus className="w-3.5 h-3.5" /> Add an address
              </button>
            </div>
          )}

          {!canAdd && formMode === null && (
            <p className="text-[11px] text-stone-400">
              You've saved {MAX_ADDRESSES} addresses, the most allowed. Delete one to add another.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
