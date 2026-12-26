"use client";

import { useActionState, useState } from "react";
import { staffAction, type StaffActionState } from "./actions";

/**
 * A one-time link, on screen for as long as it takes to hand it over.
 *
 * Shown as a QR because the person is standing there with their own phone, and that is quicker
 * and less error-prone than reading a long URL aloud. The link is a credential while it lives,
 * so it is never put in the audit log and the panel is dismissed as soon as it has been used.
 */
function SetupLink({ link, who, message }: { link: string; who: string; message: string }) {
  const [done, setDone] = useState(false);
  if (done) return null;

  return (
    <section
      role="status"
      className="mt-4 rounded-xl border-2 border-merkur-amber bg-white p-4 shadow-sm"
    >
      <p className="text-sm font-bold">{message}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/setup-qr?link=${encodeURIComponent(link)}`}
        alt={`QR code of the password link for ${who}`}
        width={220}
        height={220}
        className="mt-3 size-[220px] rounded-xl border border-merkur-deep/10"
      />
      <p className="mt-2 text-sm text-merkur-deep/80">
        Ask {who} to scan this on their own phone and choose a password. It works once, and only
        for a short while.
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-semibold">
          They have no phone here
        </summary>
        <p className="mt-2 text-xs break-all text-merkur-deep/70">{link}</p>
      </details>
      <button
        type="button"
        onClick={() => setDone(true)}
        className="mt-3 rounded-xl bg-merkur-deep px-4 py-2.5 text-sm font-bold text-white"
      >
        Done, hide it
      </button>
    </section>
  );
}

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
  usesPasswords,
}: {
  me: { id: string; name: string };
  team: Person[];
  venues: Array<{ id: string; name: string }>;
  usesPasswords: boolean;
}) {
  // One action state for the whole screen: a removed row unmounts, so a message inside it would
  // never be read — and two states meant whichever fired first stayed on screen for ever.
  const [result, submit, busy] = useActionState<StaffActionState, FormData>(staffAction, null);
  const change = submit;
  const add = submit;
  const changing = busy;
  const adding = busy;

  return (
    <>
      {result?.setupLink ? (
        <SetupLink link={result.setupLink} who={result.setupFor ?? "them"} message={result.message} />
      ) : null}

      {result && !result.setupLink ? (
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

                {usesPasswords && person.email ? (
                  <form action={change}>
                    <input type="hidden" name="staffId" value={person.id} />
                    <input type="hidden" name="intent" value="password-link" />
                    <button
                      type="submit"
                      disabled={changing || adding}
                      className="rounded-xl border-2 border-merkur-deep/20 px-3 py-2 text-sm font-bold disabled:opacity-60"
                    >
                      Password link
                    </button>
                  </form>
                ) : null}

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
        <input type="hidden" name="intent" value="add" />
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
              aria-invalid={result?.field === "name"}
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
              aria-invalid={result?.field === "email"}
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
