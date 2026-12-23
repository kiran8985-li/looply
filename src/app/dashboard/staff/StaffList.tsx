"use client";

import { useActionState } from "react";
import {
  addStaffAction,
  removeStaffAction,
  setRoleAction,
  type StaffActionState,
} from "./actions";

type Person = {
  id: string;
  name: string;
  email: string | null;
  role: "staff" | "manager";
  venueName: string;
};

export function StaffList({
  me,
  team,
  venues,
}: {
  me: { id: string; name: string };
  team: Person[];
  venues: Array<{ id: string; name: string }>;
}) {
  // One action state for the whole list: a removed row unmounts, so a message inside it would
  // never be read.
  const [changeState, change, changing] = useActionState<StaffActionState, FormData>(
    async (prev, form) =>
      form.get("intent") === "remove" ? removeStaffAction(prev, form) : setRoleAction(prev, form),
    null,
  );
  const [addState, add, adding] = useActionState<StaffActionState, FormData>(addStaffAction, null);
  const result = addState ?? changeState;

  return (
    <>
      {result ? (
        <p
          role="status"
          className={`mt-4 rounded-xl p-3 text-sm font-semibold ${
            result.ok ? "bg-merkur-sun/25" : "bg-red-50 text-red-800"
          }`}
        >
          {result.message}
        </p>
      ) : null}

      <ul className="mt-4 space-y-2">
        {team.map((person) => (
          <li key={person.id} className="rounded-xl bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-base font-bold">
                  {person.name}
                  {person.id === me.id ? (
                    <span className="ml-2 text-xs font-semibold text-merkur-deep/60">you</span>
                  ) : null}
                </p>
                <p className="text-sm text-merkur-deep/70">
                  {person.email ?? "no email"} · {person.venueName}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <form action={change} className="flex items-center gap-2">
                  <input type="hidden" name="staffId" value={person.id} />
                  <input type="hidden" name="intent" value="role" />
                  <label className="sr-only" htmlFor={`role-${person.id}`}>
                    Role for {person.name}
                  </label>
                  <select
                    id={`role-${person.id}`}
                    name="role"
                    defaultValue={person.role}
                    disabled={changing || adding}
                    className="rounded-xl border border-merkur-deep/20 px-3 py-2 text-sm font-semibold"
                  >
                    <option value="staff">Staff</option>
                    <option value="manager">Manager</option>
                  </select>
                  <button
                    type="submit"
                    disabled={changing || adding}
                    className="rounded-xl border-2 border-merkur-deep/20 px-3 py-2 text-sm font-bold disabled:opacity-60"
                  >
                    Save
                  </button>
                </form>

                {person.id === me.id ? null : (
                  <form action={change}>
                    <input type="hidden" name="staffId" value={person.id} />
                    <input type="hidden" name="intent" value="remove" />
                    <button
                      type="submit"
                      disabled={changing || adding}
                      className="rounded-xl border-2 border-red-200 px-3 py-2 text-sm font-bold text-red-800 disabled:opacity-60"
                    >
                      Remove
                    </button>
                  </form>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <form action={add} className="mt-6 max-w-xl rounded-xl bg-white p-4 shadow-sm" noValidate>
        <h3 className="text-sm font-bold">Add someone</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="name" className="block text-sm font-semibold">
              Name
            </label>
            <input
              id="name"
              name="name"
              type="text"
              required
              maxLength={60}
              aria-invalid={addState?.field === "name"}
              className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
            />
          </div>
          <div>
            <label htmlFor="email" className="block text-sm font-semibold">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              maxLength={120}
              aria-invalid={addState?.field === "email"}
              className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
            />
          </div>
          <div>
            <label htmlFor="role" className="block text-sm font-semibold">
              Role
            </label>
            <select
              id="role"
              name="role"
              defaultValue="staff"
              className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
            >
              <option value="staff">Staff</option>
              <option value="manager">Manager</option>
            </select>
          </div>
          <div>
            <label htmlFor="venueId" className="block text-sm font-semibold">
              Venue
            </label>
            <select
              id="venueId"
              name="venueId"
              defaultValue={venues[0]?.id}
              className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
            >
              {venues.map((venue) => (
                <option key={venue.id} value={venue.id}>
                  {venue.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="submit"
          disabled={adding || changing}
          className="mt-4 rounded-xl bg-merkur-deep px-5 py-3 text-base font-bold text-white disabled:opacity-60"
        >
          {adding ? "Adding…" : "Add to the team"}
        </button>
      </form>
    </>
  );
}
